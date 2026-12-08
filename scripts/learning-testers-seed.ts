/* Testers for the employee learning portal (docs/learning-portal/02-portal-guide.md §1, "Testers"):
     pnpm learning:seed-testers [--reset-passwords]
   Reads the testers from scripts/.learning-testers.json (git-ignored, real addresses stay out of the repo):
     [{ "key": "asha", "name": "Asha R", "signIn": "asha@k7support.onmicrosoft.com", "admin": "asha@k7computing.com" }, …]
   `signIn` is the address the tester's session carries (their Microsoft sign-in, or the test code door's address); `admin` is their
   /admin login. Idempotent. For each tester it makes or keeps:
   - their `learning-people` row (active), and a Learning admin row in `learning-settings.staff`;
   - a Payload user with the Learning editor role for /admin; a new user (or every one, with --reset-passwords) gets a generated
     password, written to scripts/.learning-testers-passwords.txt (git-ignored) for the portal team to hand over one by one;
   - three LP-TEST reports managed by them, lp-test-<key>-1/2/3@k7computing.com (Customer Support, Sales, Engineering), which
     sign in through the test code door when LEARNING_CODE_DOOR lists lp-test-*@k7computing.com.
   And once: the named-people assignment *LP-TEST Code of conduct* to every tester's report Three, within 7 days, dated
   2026-11-24, so those reports start overdue. The earlier walk-throughs' assignments (2–5) are closed so the round starts from the
   one yearly refresher (assignment 1). Progress for reports One and Two is made by walking them through the door, not here. */
import 'dotenv/config'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

import config from '@payload-config'
import { getPayload } from 'payload'

type Tester = { key: string; name: string; signIn: string; admin: string }
const FILE = new URL('./.learning-testers.json', import.meta.url).pathname
const OUT = new URL('./.learning-testers-passwords.txt', import.meta.url).pathname
if (!existsSync(FILE)) throw new Error(`${FILE} is missing (see the comment at the top of this script)`)
const testers = (JSON.parse(readFileSync(FILE, 'utf8')) as Tester[]).map((t) => ({ ...t, signIn: t.signIn.trim().toLowerCase(), admin: t.admin.trim().toLowerCase() }))
const resetPasswords = process.argv.includes('--reset-passwords')

const payload = await getPayload({ config })
type Doc = Record<string, unknown> & { id: number | string }
const find = async (collection: string, where: Record<string, unknown>): Promise<Doc | null> =>
  ((await payload.find({ collection: collection as never, where: where as never, limit: 1, overrideAccess: true, depth: 0 })).docs[0] as unknown as Doc) ?? null

const person = async (email: string, data: Record<string, unknown>): Promise<Doc> => {
  const found = await find('learning-people', { email: { equals: email } })
  if (found) {
    const fill = Object.fromEntries(Object.entries(data).filter(([k, v]) => v && !found[k]))
    if (found.status !== 'active') fill.status = 'active'
    if (data.managerEmail && found.managerEmail !== data.managerEmail) fill.managerEmail = data.managerEmail
    if (Object.keys(fill).length) await payload.update({ collection: 'learning-people', id: found.id, data: fill as never, overrideAccess: true })
    console.log(`learning-people: ${email} kept${Object.keys(fill).length ? ` (set ${Object.keys(fill).join(', ')})` : ''}`)
    return found
  }
  const doc = (await payload.create({ collection: 'learning-people', data: { email, status: 'active', source: 'desk', ...data } as never, overrideAccess: true })) as unknown as Doc
  console.log(`learning-people: ${email} created (${doc.id})`)
  return doc
}

const first = (name: string) => name.split(/\s+/)[0] || name
const REPORTS = [
  { n: 1, word: 'One', department: 'Customer Support', designation: 'Support Engineer', joinedOn: '2024-04-01T00:00:00.000Z' },
  { n: 2, word: 'Two', department: 'Sales', designation: 'Account Manager', joinedOn: '2025-01-06T00:00:00.000Z' },
  { n: 3, word: 'Three', department: 'Engineering', designation: 'Software Engineer', joinedOn: '2025-08-04T00:00:00.000Z' },
] as const
const reportEmail = (t: Tester, n: number) => `lp-test-${t.key}-${n}@k7computing.com`

// 1. People: the testers and their reports.
for (const t of testers) {
  await person(t.signIn, { name: t.name })
  for (const r of REPORTS) {
    await person(reportEmail(t, r.n), { name: `LP-TEST ${first(t.name)}’s report ${r.word}`, department: r.department, designation: r.designation, employeeId: `LPT-${t.key.slice(0, 3).toUpperCase()}${r.n}`, location: 'Chennai', joinedOn: r.joinedOn, managerEmail: t.signIn, source: 'import' })
  }
}

// 2. L&D roles: every tester a Learning admin, the rows already there kept.
const settings = (await payload.findGlobal({ slug: 'learning-settings' as never, overrideAccess: true, depth: 0 })) as unknown as { staff?: { email: string; name?: string; roles?: string[] }[] }
const staff = [...(settings.staff ?? [])].map(({ email, name, roles }) => ({ email, name, roles }))
let added = 0
for (const t of testers) {
  const row = staff.find((s) => s.email.trim().toLowerCase() === t.signIn)
  if (row) {
    if (!row.roles?.includes('learningAdmin')) {
      row.roles = [...(row.roles ?? []), 'learningAdmin']
      added++
    }
  } else {
    staff.push({ email: t.signIn, name: t.name, roles: ['learningAdmin'] })
    added++
  }
}
if (added) await payload.updateGlobal({ slug: 'learning-settings' as never, data: { staff } as never, overrideAccess: true })
console.log(`learning-settings: ${added} Learning admin row(s) added, ${staff.length} staff rows in all`)

// 3. /admin: a Learning editor per tester.
const handed: string[] = []
for (const t of testers) {
  const found = await find('users', { email: { equals: t.admin } })
  const password = randomBytes(12).toString('base64url')
  if (!found) {
    await payload.create({ collection: 'users', data: { email: t.admin, name: t.name, roles: ['learningEditor'], password } as never, overrideAccess: true })
    handed.push(`${t.name}\t${t.admin}\t${password}`)
    console.log(`users: ${t.admin} created as a Learning editor`)
  } else {
    const roles = (found.roles as string[] | undefined) ?? []
    const data: Record<string, unknown> = roles.includes('learningEditor') ? {} : { roles: [...roles, 'learningEditor'] }
    if (resetPasswords) data.password = password
    if (Object.keys(data).length) await payload.update({ collection: 'users', id: found.id, data: data as never, overrideAccess: true })
    if (resetPasswords) handed.push(`${t.name}\t${t.admin}\t${password}`)
    console.log(`users: ${t.admin} kept${data.roles ? ' (Learning editor added)' : ''}${resetPasswords ? ' (password reset)' : ''}`)
  }
}
if (handed.length) {
  const before = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '# /admin passwords for the learning portal testers: hand each over on its own, then delete this file.\n'
  writeFileSync(OUT, `${before}${handed.map((l) => `${new Date().toISOString().slice(0, 10)}\t${l}`).join('\n')}\n`, { mode: 0o600 })
  console.log(`${handed.length} password(s) written to ${OUT}`)
}

// 4. The round's assignments: the walk-throughs' closed, the overdue one for every report Three.
for (const id of [2, 3, 4, 5]) {
  const a = await find('learning-assignments', { id: { equals: id } })
  if (a && a.status === 'active') {
    await payload.update({ collection: 'learning-assignments', id, data: { status: 'closed' } as never, overrideAccess: true })
    console.log(`learning-assignments: ${id} closed (an earlier walk-through's)`)
  }
}
const conduct = await find('learning-courses', { title: { equals: 'LP-TEST Code of conduct' } })
if (!conduct) throw new Error('LP-TEST Code of conduct is missing: run pnpm learning:seed-dev first')
const NOTE = 'LP-TEST tester round 1: every report Three starts overdue.'
const threes = await payload.find({ collection: 'learning-people', where: { email: { in: testers.map((t) => reportEmail(t, 3)) } } as never, limit: 100, overrideAccess: true, depth: 0 })
const people = threes.docs.map((d) => d.id)
const existing = await find('learning-assignments', { note: { equals: NOTE } })
const CREATED = '2026-11-24T04:30:00.000Z'
const assignment = existing
  ? ((await payload.update({ collection: 'learning-assignments', id: existing.id, data: { people, status: 'active' } as never, overrideAccess: true })) as unknown as Doc)
  : ((await payload.create({ collection: 'learning-assignments', data: { course: conduct.id, courseTitle: 'LP-TEST Code of conduct', audience: 'people', people, dueMode: 'days', dueDays: 7, note: NOTE, status: 'active', createdBy: 'learning-testers-seed', createdAt: CREATED } as never, overrideAccess: true })) as unknown as Doc)
if (String(assignment.createdAt) !== CREATED) await payload.update({ collection: 'learning-assignments', id: assignment.id, data: { createdAt: CREATED } as never, overrideAccess: true })
const check = await find('learning-assignments', { id: { equals: assignment.id } })
console.log(`learning-assignments: ${assignment.id} (${people.length} people) dated ${String(check?.createdAt)}`)
process.exit(0)
