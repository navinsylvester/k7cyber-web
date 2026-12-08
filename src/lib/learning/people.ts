import 'server-only'
import configPromise from '@payload-config'
import { getPayload, type Where } from 'payload'

import { laudit, type LActor } from './audit'
import { cleanDept, deptKey, emailOk, filledColumns, importChanges, nameFromEmail, normEmail, parseHrDate, parsePeopleCsv, personLabel, toPerson, type PeopleImport, type Person, type PersonInput, type PersonStatus } from './model'

/* The people directory (decision 2): one `learning-people` row per employee. A row is made on the first visit with what
   Microsoft says (name, email); the HR export fills the rest through the desk's import, which adds new people and updates only
   the columns a row fills; the desk edits one person at a time. Reads are for the session helpers, the desk and the team view. */

const db = () => getPayload({ config: configPromise })
type Doc = Record<string, unknown>
const BIG = 10000
const rel = (id: string): number | string => (/^\d+$/.test(id) ? Number(id) : id)

export const findPersonByEmail = async (email: string): Promise<Person | null> => {
  const e = normEmail(email)
  if (!e) return null
  const payload = await db()
  const r = await payload.find({ collection: 'learning-people', where: { email: { equals: e } }, limit: 1, depth: 0, overrideAccess: true })
  return r.docs[0] ? toPerson(r.docs[0] as unknown as Doc) : null
}

export const loadPerson = async (id: string): Promise<Person | null> => {
  if (!/^\d+$/.test(id)) return null
  try {
    const payload = await db()
    return toPerson((await payload.findByID({ collection: 'learning-people', id: Number(id), depth: 0, overrideAccess: true })) as unknown as Doc)
  } catch {
    return null
  }
}

/** The person behind a session: found by email, made on the first visit; the sign-in time kept at most hourly. */
export const ensurePerson = async (email: string, name: string): Promise<Person> => {
  const found = await findPersonByEmail(email)
  const payload = await db()
  const now = new Date()
  if (found) {
    const stale = !found.lastSignIn || now.getTime() - new Date(found.lastSignIn).getTime() > 3600_000
    const nameless = !found.name && name
    if (stale || nameless) {
      const doc = await payload.update({ collection: 'learning-people', id: Number(found.id), overrideAccess: true, depth: 0, data: { lastSignIn: now.toISOString(), ...(nameless ? { name } : {}) } as never })
      return toPerson(doc as unknown as Doc)
    }
    return found
  }
  const e = normEmail(email)
  try {
    const doc = await payload.create({ collection: 'learning-people', overrideAccess: true, depth: 0, data: { email: e, name: name || nameFromEmail(e), status: 'active', source: 'signIn', lastSignIn: now.toISOString() } as never })
    const p = toPerson(doc as unknown as Doc)
    await laudit({ actor: { email: e, name: p.name, kind: 'person' }, object: 'learning-people', objectId: p.id, objectLabel: personLabel(p), action: 'person.first-visit', personEmail: e })
    return p
  } catch (e2) {
    // Two first requests at once: the unique email refuses the second create; read the row the first one made.
    const again = await findPersonByEmail(e)
    if (again) return again
    throw e2
  }
}

export type PeopleFilter = { q?: string; department?: string; status?: PersonStatus | 'all'; manager?: string }

export const listPeople = async (f: PeopleFilter = {}): Promise<Person[]> => {
  const payload = await db()
  const and: Where[] = []
  if (f.status && f.status !== 'all') and.push({ status: { equals: f.status } })
  if (f.manager) and.push({ managerEmail: { equals: normEmail(f.manager) } })
  if (f.q?.trim()) {
    const q = f.q.trim()
    and.push({ or: [{ email: { like: q } }, { name: { like: q } }, { employeeId: { like: q } }, { designation: { like: q } }] })
  }
  const r = await payload.find({ collection: 'learning-people', where: and.length ? { and } : {}, limit: BIG, depth: 0, sort: 'name', overrideAccess: true })
  const rows = (r.docs as unknown as Doc[]).map(toPerson)
  // Departments compare without case or spaces, which the database's equality does not; filter here.
  return f.department ? rows.filter((p) => (f.department === '—' ? !p.department : deptKey(p.department) === deptKey(f.department))) : rows
}

export const activePeople = (): Promise<Person[]> => listPeople({ status: 'active' })

/** The departments in use, merged with the settings' list, for filters and the assignment form. */
export const departmentsInUse = async (configured: string[]): Promise<string[]> => {
  const people = await listPeople({ status: 'all' })
  const all = [...configured, ...people.map((p) => p.department).filter(Boolean)]
  return all.filter((d, i) => all.findIndex((o) => deptKey(o) === deptKey(d)) === i).sort((a, b) => a.localeCompare(b))
}

export type ImportResult = { ok: true; created: number; updated: number; unchanged: number; errors: PeopleImport['errors'] } | { ok: false; error: string; errors: PeopleImport['errors'] }

/** The HR export: new people added (source *import*), existing ones updated in the columns the row filled, each change audited. */
export const importPeople = async (csv: string, actor: LActor): Promise<ImportResult> => {
  if (csv.length > 5_000_000) return { ok: false, error: 'The file is larger than 5 MB.', errors: [] }
  const parsed = parsePeopleCsv(csv)
  if (!parsed.rows.length) return { ok: false, error: parsed.errors[0]?.message ?? 'No person in the file.', errors: parsed.errors }
  const payload = await db()
  const existing = new Map((await listPeople({ status: 'all' })).map((p) => [p.email, p]))
  let created = 0
  let updated = 0
  let unchanged = 0
  for (const row of parsed.rows) {
    const p = existing.get(row.email)
    if (!p) {
      const doc = await payload.create({ collection: 'learning-people', overrideAccess: true, depth: 0, data: { email: row.email, name: row.name || nameFromEmail(row.email), employeeId: row.employeeId, department: row.department, designation: row.designation, location: row.location, managerEmail: row.managerEmail, joinedOn: row.joinedOn, status: row.status ?? 'active', source: 'import' } as never })
      created++
      await laudit({ actor, object: 'learning-people', objectId: String(doc.id), objectLabel: row.name || row.email, action: 'person.imported', to: [row.department, row.designation].filter(Boolean).join(' · '), personEmail: row.email })
      continue
    }
    const changes = importChanges(p, row, filledColumns(row))
    if (!Object.keys(changes).length) {
      unchanged++
      continue
    }
    await payload.update({ collection: 'learning-people', id: Number(p.id), overrideAccess: true, depth: 0, data: changes as never })
    updated++
    await laudit({ actor, object: 'learning-people', objectId: p.id, objectLabel: personLabel(p), action: 'person.updated', from: Object.keys(changes).map((k) => `${k}: ${String((p as unknown as Doc)[k] ?? '') || '—'}`).join(' · '), to: Object.entries(changes).map(([k, v]) => `${k}: ${String(v ?? '') || '—'}`).join(' · '), personEmail: p.email, comment: 'HR import' })
  }
  return { ok: true, created, updated, unchanged, errors: parsed.errors }
}

export type PersonEdit = Partial<Omit<PersonInput, 'email' | 'status'>> & { status?: PersonStatus }

/** The desk's edit of one person: department, designation, location, manager, employee ID, joining date, status. */
export const updatePerson = async (p: Person, form: { name: string; employeeId: string; department: string; designation: string; location: string; managerEmail: string; joinedOn: string; status: string }, actor: LActor): Promise<{ ok: true; changed: string[] } | { ok: false; error: string }> => {
  const manager = normEmail(form.managerEmail)
  if (manager && !emailOk(manager)) return { ok: false, error: 'The manager’s address is not an email address.' }
  if (manager && manager === p.email) return { ok: false, error: 'A person cannot be their own manager.' }
  const joined = parseHrDate(form.joinedOn)
  if (joined === 'bad') return { ok: false, error: 'The joining date is not a date (2024-06-03 or 03-06-2024).' }
  const next = { name: form.name.trim(), employeeId: form.employeeId.trim(), department: cleanDept(form.department), designation: form.designation.trim(), location: form.location.trim(), managerEmail: manager, joinedOn: joined, status: (form.status === 'left' ? 'left' : 'active') as PersonStatus }
  const changed: string[] = []
  const data: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(next)) {
    const now = k === 'joinedOn' ? (p.joinedOn ? p.joinedOn.slice(0, 10) : null) : (p as unknown as Doc)[k]
    const nv = k === 'joinedOn' ? (v ? String(v).slice(0, 10) : null) : v
    if ((now ?? '') !== (nv ?? '')) {
      changed.push(k)
      data[k] = v
    }
  }
  if (!changed.length) return { ok: true, changed }
  const payload = await db()
  await payload.update({ collection: 'learning-people', id: Number(p.id), overrideAccess: true, depth: 0, data: data as never })
  await laudit({ actor, object: 'learning-people', objectId: p.id, objectLabel: personLabel(p), action: 'person.edited', from: changed.map((k) => `${k}: ${String((p as unknown as Doc)[k] ?? '') || '—'}`).join(' · '), to: changed.map((k) => `${k}: ${String(data[k] ?? '') || '—'}`).join(' · '), personEmail: p.email })
  return { ok: true, changed }
}

/** Adds one person by hand on the desk (someone not yet in the HR file, or a contractor). */
export const addPerson = async (form: { email: string; name: string; department: string; managerEmail: string }, actor: LActor): Promise<{ ok: true; person: Person } | { ok: false; error: string }> => {
  const email = normEmail(form.email)
  if (!emailOk(email)) return { ok: false, error: 'Give a work email address.' }
  if (await findPersonByEmail(email)) return { ok: false, error: `${email} is already in the directory.` }
  const manager = normEmail(form.managerEmail)
  if (manager && !emailOk(manager)) return { ok: false, error: 'The manager’s address is not an email address.' }
  const payload = await db()
  const doc = await payload.create({ collection: 'learning-people', overrideAccess: true, depth: 0, data: { email, name: form.name.trim() || nameFromEmail(email), department: cleanDept(form.department), managerEmail: manager, status: 'active', source: 'desk' } as never })
  const person = toPerson(doc as unknown as Doc)
  await laudit({ actor, object: 'learning-people', objectId: person.id, objectLabel: personLabel(person), action: 'person.added', to: person.department, personEmail: email })
  return { ok: true, person }
}

export const peopleByIds = async (ids: string[]): Promise<Person[]> => {
  if (!ids.length) return []
  const payload = await db()
  const r = await payload.find({ collection: 'learning-people', where: { id: { in: ids.map(rel) } }, limit: BIG, depth: 0, overrideAccess: true })
  return (r.docs as unknown as Doc[]).map(toPerson)
}

/** Direct reports of a manager (active people whose manager is this address). */
export const directReports = (managerEmail: string): Promise<Person[]> => listPeople({ manager: managerEmail, status: 'active' })
