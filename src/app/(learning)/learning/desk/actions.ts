'use server'

import { redirect } from 'next/navigation'

import { createAssignment, DESK_ASSIGNMENTS, loadAssignment, setAssignmentStatus } from '@/lib/learning/assignments'
import { DESK_CERTIFICATES, loadCertificate, revokeCertificate } from '@/lib/learning/certificates'
import { loadCourse } from '@/lib/learning/content'
import { copyPartnerCourse } from '@/lib/learning/copy'
import { DESK_COURSES, importQuestions } from '@/lib/learning/desk'
import { cleanDept, DESK, emailOk, normEmail, normaliseLearningSettings, parseDays, STAFF_ROLES, type AssignmentInput, type Audience, type StaffRole } from '@/lib/learning/model'
import { addPerson, importPeople, listPeople, loadPerson, updatePerson } from '@/lib/learning/people'
import { requireLearningRole } from '@/lib/learning/session'
import { getLearningSettings, saveLearningSettings } from '@/lib/learning/settings'
import { runSweep } from '@/lib/learning/sweep'

/* The learning desk's moves. Each re-checks the Learning admin role on the server (a Learning reporter reads, never writes); the
   library validates, writes the trail and tells the people concerned. */

const f = (form: FormData, k: string): string => String(form.get(k) ?? '').trim()
const back = (path: string, q: Record<string, string>): never => redirect(`${path}?${new URLSearchParams(q).toString()}`)
const admin = (next: string) => requireLearningRole(['learningAdmin'], next)
const lines = (errors: { line: number; message: string }[]): Record<string, string> => (errors.length ? { lines: errors.slice(0, 25).map((e) => `Line ${e.line}: ${e.message}`).join('|') } : {})

export async function runSweepAction(form: FormData): Promise<void> {
  const to = f(form, 'back') || DESK
  await admin(to)
  const r = await runSweep()
  back(to, { ok: `Sweep run: ${r.assigned} told of an assignment, ${r.dueSoon} due soon, ${r.overdue} overdue (${r.managers} to managers), ${r.certificatesExpired} certificates expired, ${r.certificatesReminded} reminded.${r.errors.length ? ` ${r.errors.length} errors: ${r.errors.slice(0, 2).join('; ')}` : ''}` })
}

/* ---------- People ---------- */

const PEOPLE = `${DESK}/people`

export async function importPeopleAction(form: FormData): Promise<void> {
  const me = await admin(PEOPLE)
  const file = form.get('csv')
  if (!(file instanceof File) || !file.size) return back(PEOPLE, { error: 'Choose the HR export as a CSV file.' })
  if (file.size > 5_000_000) return back(PEOPLE, { error: 'The file is larger than 5 MB.' })
  const r = await importPeople(await file.text(), me.actor)
  if (!r.ok) return back(PEOPLE, { error: r.error, ...lines(r.errors) })
  back(PEOPLE, { ok: `Imported: ${r.created} added, ${r.updated} updated, ${r.unchanged} unchanged${r.errors.length ? `; ${r.errors.length} row${r.errors.length === 1 ? '' : 's'} refused` : ''}.`, ...lines(r.errors) })
}

export async function addPersonAction(form: FormData): Promise<void> {
  const me = await admin(PEOPLE)
  const r = await addPerson({ email: f(form, 'email'), name: f(form, 'name'), department: f(form, 'department'), managerEmail: f(form, 'managerEmail') }, me.actor)
  if (!r.ok) return back(PEOPLE, { error: r.error })
  redirect(`${PEOPLE}/${r.person.id}?ok=${encodeURIComponent('Added to the directory.')}`)
}

export async function updatePersonAction(form: FormData): Promise<void> {
  const id = f(form, 'id')
  const path = `${PEOPLE}/${encodeURIComponent(id)}`
  const me = await admin(path)
  const p = await loadPerson(id)
  if (!p) redirect(PEOPLE)
  const r = await updatePerson(p, { name: f(form, 'name'), employeeId: f(form, 'employeeId'), department: f(form, 'department'), designation: f(form, 'designation'), location: f(form, 'location'), managerEmail: f(form, 'managerEmail'), joinedOn: f(form, 'joinedOn'), status: f(form, 'status') }, me.actor)
  if (!r.ok) return back(path, { error: r.error })
  back(path, { ok: r.changed.length ? `Saved: ${r.changed.join(', ')}.` : 'Nothing changed.' })
}

/* ---------- Courses ---------- */

export async function importQuestionsAction(form: FormData): Promise<void> {
  const courseId = f(form, 'courseId')
  const path = `${DESK_COURSES}/${encodeURIComponent(courseId)}`
  const me = await admin(path)
  const course = await loadCourse(courseId)
  if (!course) redirect(DESK_COURSES)
  const file = form.get('csv')
  if (!(file instanceof File) || !file.size) return back(path, { error: 'Choose a CSV file.' })
  const r = await importQuestions(course, await file.text(), me.actor)
  if (!r.ok) return back(path, { error: r.error, ...lines(r.errors) })
  back(path, { ok: `${r.imported} question${r.imported === 1 ? '' : 's'} imported${r.errors.length ? `; ${r.errors.length} row${r.errors.length === 1 ? '' : 's'} refused` : ''}.`, ...lines(r.errors) })
}

export async function copyPartnerCourseAction(form: FormData): Promise<void> {
  const me = await admin(DESK_COURSES)
  const r = await copyPartnerCourse(f(form, 'partnerCourseId'), f(form, 'trackId'), me.actor)
  if (!r.ok) return back(DESK_COURSES, { error: r.error })
  redirect(`${DESK_COURSES}/${r.course.id}?ok=${encodeURIComponent(`Copied as a draft: ${r.modules} modules, ${r.files} files, ${r.questions} questions${r.missingFiles.length ? `; ${r.missingFiles.length} file(s) were missing on disk and were left out` : ''}. Review it and publish it in the admin.`)}`)
}

/* ---------- Assignments ---------- */

const num = (v: string): number | null => (v && Number.isFinite(Number(v)) ? Math.round(Number(v)) : null)

export async function createAssignmentAction(form: FormData): Promise<void> {
  const me = await admin(`${DESK_ASSIGNMENTS}/new`)
  const audience = (['everyone', 'departments', 'people'].includes(f(form, 'audience')) ? f(form, 'audience') : 'everyone') as Audience
  const dueMode = f(form, 'dueMode') === 'date' ? 'date' : 'days'
  // Named people come as pasted work emails, resolved against the directory; an unknown one is refused by name.
  const emails = [...new Set(f(form, 'peopleEmails').split(/[\s,;]+/).map(normEmail).filter(Boolean))]
  let people: string[] = []
  if (audience === 'people') {
    const byEmail = new Map((await listPeople({ status: 'active' })).map((p) => [p.email, p.id]))
    const missing = emails.filter((e) => !byEmail.has(e))
    if (missing.length) return back(`${DESK_ASSIGNMENTS}/new`, { error: `Not an active person in the directory: ${missing.slice(0, 10).join(', ')}${missing.length > 10 ? ` and ${missing.length - 10} more` : ''}. Add them on People, or check the address.`, courseId: f(form, 'courseId'), emails: emails.join('\n') })
    people = emails.map((e) => byEmail.get(e)!)
  }
  const input: AssignmentInput = {
    courseId: f(form, 'courseId'),
    audience,
    departments: form.getAll('departments').map((x) => cleanDept(x)).filter(Boolean),
    people,
    dueMode,
    dueDate: dueMode === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(f(form, 'dueDate')) ? `${f(form, 'dueDate')}T00:00:00.000Z` : null,
    dueDays: num(f(form, 'dueDays')) ?? 30,
    recurMonths: num(f(form, 'recurMonths')),
    minVersion: num(f(form, 'minVersion')),
    note: f(form, 'note').slice(0, 1000),
  }
  const r = await createAssignment(input, me.actor)
  if (!r.ok) return back(`${DESK_ASSIGNMENTS}/new`, { error: r.error, courseId: input.courseId })
  redirect(`${DESK_ASSIGNMENTS}/${r.assignment.id}?ok=${encodeURIComponent(`Assigned to ${r.reached} ${r.reached === 1 ? 'person' : 'people'}; ${r.told} told.`)}`)
}

export async function setAssignmentStatusAction(form: FormData): Promise<void> {
  const id = f(form, 'id')
  const path = `${DESK_ASSIGNMENTS}/${encodeURIComponent(id)}`
  const me = await admin(path)
  const a = await loadAssignment(id)
  if (!a) redirect(DESK_ASSIGNMENTS)
  const status = f(form, 'status') === 'closed' ? 'closed' : 'active'
  await setAssignmentStatus(a, status, me.actor)
  back(path, { ok: status === 'closed' ? 'Closed: nobody is told about it any more, and it leaves the learners’ lists.' : 'Reopened.' })
}

/* ---------- Certificates ---------- */

export async function revokeCertificateAction(form: FormData): Promise<void> {
  const id = f(form, 'id')
  const path = `${DESK_CERTIFICATES}/${encodeURIComponent(id)}`
  const me = await admin(path)
  const c = await loadCertificate(id)
  if (!c) redirect(DESK_CERTIFICATES)
  const r = await revokeCertificate(c, f(form, 'reason'), me.actor)
  if (!r.ok) return back(path, { error: r.error })
  back(path, { ok: 'Revoked; the holder has been told.' })
}

/* ---------- Settings ---------- */

export async function saveSettingsAction(form: FormData): Promise<void> {
  const path = `${DESK}/settings`
  await admin(path)
  const current = await getLearningSettings()
  const staff: { email: string; name: string; roles: StaffRole[] }[] = []
  const emails = form.getAll('staffEmail').map(String)
  const names = form.getAll('staffName').map(String)
  for (let i = 0; i < emails.length; i++) {
    const email = normEmail(emails[i])
    if (!email) continue
    if (!emailOk(email)) return back(path, { error: `“${emails[i]}” is not an email address.` })
    const roles = STAFF_ROLES.filter((r) => form.get(`staffRole_${i}_${r}`) === 'on')
    staff.push({ email, name: (names[i] ?? '').trim(), roles })
  }
  const newEmail = normEmail(f(form, 'newEmail'))
  if (newEmail) {
    if (!emailOk(newEmail)) return back(path, { error: `“${f(form, 'newEmail')}” is not an email address.` })
    staff.push({ email: newEmail, name: f(form, 'newName'), roles: STAFF_ROLES.filter((r) => form.get(`newRole_${r}`) === 'on') })
  }
  const next = normaliseLearningSettings({
    staff,
    devStaffPass: form.get('devStaffPass') === 'on',
    departments: f(form, 'departments')
      .split(/\n/)
      .map((x) => x.trim())
      .filter(Boolean),
    dueSoonDays: Number(f(form, 'dueSoonDays')),
    newJoinerDays: Number(f(form, 'newJoinerDays')),
    notifyManagers: form.get('notifyManagers') === 'on',
    emailEnabled: form.get('emailEnabled') === 'on',
    training: { watchShare: Number(f(form, 'watchShare')) / 100, passMark: Number(f(form, 'passMark')), timeLimitMinutes: Number(f(form, 'timeLimitMinutes')), questionsPerTest: Number(f(form, 'questionsPerTest')), showAnswers: form.get('showAnswers') === 'on' },
    certificates: { validityMonths: Number(f(form, 'validityMonths')), reminderDays: parseDays(f(form, 'reminderDays')), meritFrom: Number(f(form, 'meritFrom')), distinctionFrom: Number(f(form, 'distinctionFrom')), issuer: f(form, 'issuer') || current.certificates.issuer },
  })
  if (!next.staff.some((m) => m.roles.includes('learningAdmin')) && current.staff.some((m) => m.roles.includes('learningAdmin'))) return back(path, { error: 'Keep at least one Learning admin on the list.' })
  await saveLearningSettings(next)
  back(path, { ok: 'Settings saved.' })
}
