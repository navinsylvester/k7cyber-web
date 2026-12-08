import 'server-only'
import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { askable, courseRules, questionsFromCsv, questionValid, type Attempt, type CourseRules, type CsvImport, type Question } from '@/lib/partner/training-model'

import { completionsFor, listAssignments, type AssignmentSummary } from './assignments'
import { laudit, type LActor } from './audit'
import { listCourses, listModules, listQuestions, listTracks, loadCourse, loadTrack, rel } from './content'
import { completedModules, DESK, latestCompletion, lCertState, toCompletion, toLAttempt, toLProgress, type Assignment, type Completion, type LCourse, type LModule, type LTrack, type Person } from './model'
import { listPeople } from './people'
import { getLearningSettings } from './settings'

/* The learning desk's reads and its one content move (L2, L6): the course ledger and sheet with the learners, the bank's CSV
   import, the home's counters. Content itself is edited in /admin by a learning editor. */

export const DESK_COURSES = `${DESK}/courses`
const db = () => getPayload({ config: configPromise })
type Doc = Record<string, unknown>
const BIG = 20000
const since = (days: number): string => new Date(Date.now() - days * 86400000).toISOString()

export type DeskCounts = { people: number; noDepartment: number; neverSignedIn: number; published: number; draft: number; assignments: number; completions30: number; banksEmpty: number; certsValid: number; certsExpiring: number }

export const deskCounts = async (): Promise<DeskCounts> => {
  const payload = await db()
  const [people, courses, assignments, comps, settings, certs] = await Promise.all([
    listPeople({ status: 'active' }),
    listCourses({ status: 'all' }),
    listAssignments('active'),
    payload.count({ collection: 'learning-completions', where: { completedAt: { greater_than: since(30) } }, overrideAccess: true }),
    getLearningSettings(),
    payload.find({ collection: 'learning-certificates', where: { status: { equals: 'valid' } }, limit: BIG, depth: 0, overrideAccess: true }),
  ])
  const published = courses.filter((c) => c.status === 'published')
  const testCourses = published.filter((c) => c.assessment === 'test')
  const bank = askable(await listQuestions(testCourses.map((c) => c.id)))
  const states = (certs.docs as unknown as Doc[]).map((d) => lCertState({ status: 'valid', expiresAt: (d.expiresAt as string) || null }, settings.certificates.reminderDays))
  return {
    people: people.length,
    noDepartment: people.filter((p) => !p.department).length,
    neverSignedIn: people.filter((p) => !p.lastSignIn).length,
    published: published.length,
    draft: courses.filter((c) => c.status === 'draft').length,
    assignments: assignments.length,
    completions30: comps.totalDocs,
    banksEmpty: testCourses.filter((c) => !bank.some((q) => q.courseId === c.id)).length,
    certsValid: states.filter((s) => s === 'valid').length,
    certsExpiring: states.filter((s) => s === 'expiring').length,
  }
}

export type DeskCourseRow = { course: LCourse; track: LTrack | null; modules: number; modulesDraft: number; bank: number; learners: number; completed: number; attempts: number; passRate: number | null; assignments: number }

export const courseLedger = async (): Promise<DeskCourseRow[]> => {
  const payload = await db()
  const [tracks, courses, assignments] = await Promise.all([listTracks('all'), listCourses({ status: 'all' }), listAssignments('active')])
  const ids = courses.map((c) => c.id)
  const [modules, questions, progress, attempts, comps] = await Promise.all([
    listModules(ids, false),
    listQuestions(ids),
    payload.find({ collection: 'learning-progress', limit: BIG, depth: 0, overrideAccess: true }),
    payload.find({ collection: 'learning-attempts', where: { status: { not_equals: 'open' } }, limit: BIG, depth: 0, overrideAccess: true }),
    payload.find({ collection: 'learning-completions', limit: BIG, depth: 0, overrideAccess: true }),
  ])
  const prog = (progress.docs as unknown as Doc[]).map(toLProgress)
  const att = (attempts.docs as unknown as Doc[]).map(toLAttempt)
  const done = (comps.docs as unknown as Doc[]).map(toCompletion)
  const ask = askable(questions)
  return courses.map((course) => {
    const mods = modules.filter((m) => m.courseId === course.id)
    const a = att.filter((x) => x.courseId === course.id)
    const learners = new Set([...prog.filter((x) => x.courseId === course.id).map((x) => x.userId), ...a.map((x) => x.userId)])
    const takers = new Set(a.map((x) => x.userId)).size
    const passed = new Set(a.filter((x) => x.passed).map((x) => x.userId)).size
    return {
      course,
      track: tracks.find((t) => t.id === course.trackId) ?? null,
      modules: mods.filter((m) => m.status === 'published').length,
      modulesDraft: mods.filter((m) => m.status !== 'published').length,
      bank: ask.filter((q) => q.courseId === course.id).length,
      learners: learners.size,
      completed: new Set(done.filter((x) => x.courseId === course.id).map((x) => x.personId)).size,
      attempts: a.length,
      passRate: takers ? Math.round((passed / takers) * 100) : null,
      assignments: assignments.filter((x) => x.courseId === course.id).length,
    }
  })
}

export type DeskLearner = { personId: string; name: string; email: string; department: string; modulesDone: number; modulesTotal: number; attempts: number; best: Attempt | null; completion: Completion | null; lastActivity: string | null }
export type DeskCourseView = { course: LCourse; track: LTrack | null; rules: CourseRules; modules: LModule[]; bank: Question[]; askable: number; invalid: { q: Question; why: string }[]; learners: DeskLearner[]; recent: Attempt[]; assignments: Assignment[] }

export const deskCourseView = async (courseId: string): Promise<DeskCourseView | null> => {
  const course = await loadCourse(courseId)
  if (!course) return null
  const payload = await db()
  const [track, modules, bank, settings, progress, attempts, assignments] = await Promise.all([
    loadTrack(course.trackId),
    listModules([course.id], false),
    listQuestions([course.id]),
    getLearningSettings(),
    payload.find({ collection: 'learning-progress', where: { course: { equals: rel(course.id) } }, limit: BIG, depth: 1, overrideAccess: true }),
    payload.find({ collection: 'learning-attempts', where: { course: { equals: rel(course.id) } }, limit: BIG, depth: 1, sort: '-startedAt', overrideAccess: true }),
    listAssignments('all', course.id),
  ])
  const rules = courseRules(course, settings.training)
  const live = modules.filter((m) => m.status === 'published')
  const people = new Map<string, DeskLearner>()
  const seen = (doc: Doc): DeskLearner => {
    const p = (typeof doc.person === 'object' && doc.person ? doc.person : {}) as Doc
    const id = String(p.id ?? doc.person ?? '')
    let l = people.get(id)
    if (!l) {
      l = { personId: id, name: String(p.name ?? ''), email: String(p.email ?? ''), department: String(p.department ?? ''), modulesDone: 0, modulesTotal: live.length, attempts: 0, best: null, completion: null, lastActivity: null }
      people.set(id, l)
    }
    return l
  }
  const progByPerson = new Map<string, ReturnType<typeof toLProgress>[]>()
  for (const d of progress.docs as unknown as Doc[]) {
    const p = toLProgress(d)
    const l = seen(d)
    progByPerson.set(l.personId, [...(progByPerson.get(l.personId) ?? []), p])
    if (!l.lastActivity || p.updatedAt > l.lastActivity) l.lastActivity = p.updatedAt
  }
  for (const [pid, rows] of progByPerson) people.get(pid)!.modulesDone = completedModules(live, rows, rules).size
  const att = (attempts.docs as unknown as Doc[]).map((d) => ({ d, a: toLAttempt(d) }))
  for (const { d, a } of att) {
    const l = seen(d)
    if (a.status === 'open') continue
    l.attempts++
    if (!l.best || Number(a.passed) - Number(l.best.passed) > 0 || (a.passed === l.best.passed && (a.score ?? 0) > (l.best.score ?? 0))) l.best = a
    const at = a.submittedAt ?? a.startedAt
    if (!l.lastActivity || at > l.lastActivity) l.lastActivity = at
  }
  const comps = await completionsFor([course.id], [...people.keys()])
  for (const l of people.values()) l.completion = latestCompletion(comps.get(`${l.personId}:${course.id}`) ?? [])
  const invalid = bank.map((q) => ({ q, why: q.active ? (questionValid(q) ?? '') : 'Inactive' })).filter((x) => x.why)
  return { course, track, rules, modules, bank, askable: askable(bank).length, invalid, learners: [...people.values()].sort((a, b) => (b.lastActivity ?? '').localeCompare(a.lastActivity ?? '')), recent: att.map((x) => x.a).filter((a) => a.status !== 'open').slice(0, 20), assignments }
}

export type BankImport = { ok: true; imported: number; errors: CsvImport['errors'] } | { ok: false; error: string; errors: CsvImport['errors'] }

/** The bank from a CSV in the partner template's columns, appended to the course; bad rows reported by line. */
export const importQuestions = async (course: LCourse, csv: string, actor: LActor): Promise<BankImport> => {
  if (csv.length > 2_000_000) return { ok: false, error: 'The file is larger than 2 MB.', errors: [] }
  const parsed = questionsFromCsv(csv)
  if (!parsed.questions.length) return { ok: false, error: parsed.errors[0]?.message ?? 'No question in the file.', errors: parsed.errors }
  const payload = await db()
  const at = new Date().toISOString()
  for (const q of parsed.questions) await payload.create({ collection: 'learning-questions', overrideAccess: true, depth: 0, data: { course: Number(course.id), type: q.type, text: q.text, options: q.options, explanation: q.explanation, topic: q.topic, active: true, importedAt: at } as never })
  await laudit({ actor, object: 'learning-courses', objectId: course.id, objectLabel: course.title, action: 'bank.imported', to: `${parsed.questions.length} questions`, comment: parsed.errors.length ? `${parsed.errors.length} row${parsed.errors.length === 1 ? '' : 's'} refused` : '' })
  return { ok: true, imported: parsed.questions.length, errors: parsed.errors }
}

/* ---------- One person on the desk ---------- */

export type PersonRecord = { completions: (Completion & { courseTitle: string })[]; inProgress: { course: LCourse; modulesDone: number; modulesTotal: number; lastActivity: string }[] }

export const personRecord = async (person: Person): Promise<PersonRecord> => {
  const payload = await db()
  const [comps, progress] = await Promise.all([
    payload.find({ collection: 'learning-completions', where: { person: { equals: rel(person.id) } }, limit: BIG, depth: 1, sort: '-completedAt', overrideAccess: true }),
    payload.find({ collection: 'learning-progress', where: { person: { equals: rel(person.id) } }, limit: BIG, depth: 0, overrideAccess: true }),
  ])
  const completions = (comps.docs as unknown as Doc[]).map((d) => ({ ...toCompletion(d), courseTitle: String((d.course as Doc | null)?.title ?? '') }))
  const prog = (progress.docs as unknown as Doc[]).map(toLProgress)
  const courseIds = [...new Set(prog.map((p) => p.courseId))].filter((id) => !completions.some((c) => c.courseId === id))
  const [courses, modules, settings] = await Promise.all([listCourses({ ids: courseIds }), listModules(courseIds), getLearningSettings()])
  const inProgress = courses.map((course) => {
    const mods = modules.filter((m) => m.courseId === course.id)
    const mine = prog.filter((p) => p.courseId === course.id)
    return { course, modulesDone: completedModules(mods, mine, courseRules(course, settings.training)).size, modulesTotal: mods.length, lastActivity: mine.map((p) => p.updatedAt).sort().pop() ?? '' }
  })
  return { completions, inProgress }
}

export type { AssignmentSummary }
