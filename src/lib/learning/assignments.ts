import 'server-only'
import configPromise from '@payload-config'
import { getPayload, type Where } from 'payload'

import { laudit, type LActor } from './audit'
import { listCourses, loadCourse, rel } from './content'
import { assignmentProblem, assignmentReaches, assignStanding, ASSIGN_ORDER, dueText, LEARNING, noticeKey, personLabel, toAssignment, toCompletion, type Assignment, type AssignmentInput, type AssignStanding, type Completion, type LearningSettings, type Person } from './model'
import { lnotify } from './notify'
import { activePeople, peopleByIds } from './people'
import { getLearningSettings } from './settings'

/* Assignments (decision 3, L3): a course assigned to everyone, departments or named people, due on a date or within N days of
   reaching the person, optionally recurring. Where a person stands on one is computed (`assignStanding`) from their
   completions, never stored, so a completion, an HR change of department or a new joiner is reflected at once. The notices are
   the sweep's (sweep.ts); a new assignment tells the people it reaches straight away. */

const db = () => getPayload({ config: configPromise })
type Doc = Record<string, unknown>
const BIG = 10000

export const DESK_ASSIGNMENTS = `${LEARNING}/desk/assignments`

export type PersonAssignment = { assignment: Assignment; standing: AssignStanding }

export const listAssignments = async (status: 'active' | 'closed' | 'all' = 'active', courseId?: string): Promise<Assignment[]> => {
  const payload = await db()
  const and: Where[] = []
  if (status !== 'all') and.push({ status: { equals: status } })
  if (courseId) and.push({ course: { equals: rel(courseId) } })
  const r = await payload.find({ collection: 'learning-assignments', where: and.length ? { and } : {}, limit: 1000, depth: 1, sort: '-createdAt', overrideAccess: true })
  return (r.docs as unknown as Doc[]).map(toAssignment)
}

export const loadAssignment = async (id: string): Promise<Assignment | null> => {
  if (!/^\d+$/.test(id)) return null
  try {
    const payload = await db()
    return toAssignment((await payload.findByID({ collection: 'learning-assignments', id: Number(id), depth: 1, overrideAccess: true })) as unknown as Doc)
  } catch {
    return null
  }
}

/** Every completion of the given courses, by person then course. */
export const completionsFor = async (courseIds: string[], personIds?: string[]): Promise<Map<string, Completion[]>> => {
  const out = new Map<string, Completion[]>()
  if (!courseIds.length || (personIds && !personIds.length)) return out
  const payload = await db()
  const and: Where[] = [{ course: { in: courseIds.map(rel) } }]
  if (personIds) and.push({ person: { in: personIds.map(rel) } })
  const r = await payload.find({ collection: 'learning-completions', where: { and }, limit: BIG * 5, depth: 0, sort: '-completedAt', overrideAccess: true })
  for (const c of (r.docs as unknown as Doc[]).map(toCompletion)) {
    const k = `${c.personId}:${c.courseId}`
    out.set(k, [...(out.get(k) ?? []), c])
  }
  return out
}

/** The active assignments that reach a person, with where they stand on each; the most pressing first. */
export const reachingAssignments = async (person: Person, settings?: LearningSettings, now = new Date()): Promise<PersonAssignment[]> => {
  const st = settings ?? (await getLearningSettings())
  const mine = (await listAssignments('active')).filter((a) => assignmentReaches(a, person))
  if (!mine.length) return []
  const comps = await completionsFor([...new Set(mine.map((a) => a.courseId))], [person.id])
  return mine
    .map((assignment) => ({ assignment, standing: assignStanding(assignment, person, comps.get(`${person.id}:${assignment.courseId}`) ?? [], st, now) }))
    .sort((a, b) => ASSIGN_ORDER[a.standing.state] - ASSIGN_ORDER[b.standing.state] || a.standing.dueAt.localeCompare(b.standing.dueAt))
}

export type RosterRow = { person: Person; standing: AssignStanding }

/** Everyone an assignment reaches, with their standing; the most pressing first. */
export const rosterOf = async (a: Assignment, people?: Person[], settings?: LearningSettings, now = new Date()): Promise<RosterRow[]> => {
  const st = settings ?? (await getLearningSettings())
  const reached = (people ?? (await activePeople())).filter((p) => assignmentReaches(a, p))
  const comps = await completionsFor([a.courseId], reached.map((p) => p.id))
  return reached
    .map((person) => ({ person, standing: assignStanding(a, person, comps.get(`${person.id}:${a.courseId}`) ?? [], st, now) }))
    .sort((x, y) => ASSIGN_ORDER[x.standing.state] - ASSIGN_ORDER[y.standing.state] || x.standing.dueAt.localeCompare(y.standing.dueAt) || personLabel(x.person).localeCompare(personLabel(y.person)))
}

export type AssignmentSummary = { assignment: Assignment; reached: number; done: number; dueSoon: number; overdue: number }

export const assignmentSummaries = async (status: 'active' | 'closed' | 'all' = 'active'): Promise<AssignmentSummary[]> => {
  const [list, people, st] = await Promise.all([listAssignments(status), activePeople(), getLearningSettings()])
  const out: AssignmentSummary[] = []
  for (const a of list) {
    const roster = await rosterOf(a, people, st)
    out.push({ assignment: a, reached: roster.length, done: roster.filter((r) => r.standing.state === 'done').length, dueSoon: roster.filter((r) => r.standing.state === 'dueSoon').length, overdue: roster.filter((r) => r.standing.state === 'overdue').length })
  }
  return out
}

/** Tells one person about an assignment, once. */
export const tellAssigned = async (a: Assignment, p: Person, standing: AssignStanding): Promise<boolean> => {
  if (standing.state === 'done') return false
  const r = await lnotify({ event: 'assignment.assigned', key: noticeKey('assigned', a.id, p.id, standing.cycle), subject: `Assigned: ${a.courseTitle}`, body: `L&D has assigned you “${a.courseTitle}”, due ${standing.dueAt.slice(0, 10).split('-').reverse().join('-')}.${a.note ? `\n\n${a.note}` : ''}`, href: `${LEARNING}/courses/${a.courseId}`, to: { kind: 'person', email: p.email, name: p.name }, linkLabel: 'Open the course' })
  return !r.skipped
}

export type CreateResult = { ok: true; assignment: Assignment; reached: number; told: number } | { ok: false; error: string }

export const createAssignment = async (input: AssignmentInput, actor: LActor): Promise<CreateResult> => {
  const bad = assignmentProblem(input)
  if (bad) return { ok: false, error: bad }
  const course = await loadCourse(input.courseId)
  if (!course) return { ok: false, error: 'No such course.' }
  if (course.status !== 'published') return { ok: false, error: 'Only a published course can be assigned; publish it in the admin first.' }
  if (input.audience === 'people') {
    const found = await peopleByIds(input.people)
    if (found.length !== input.people.length) return { ok: false, error: 'One of the people named is not in the directory.' }
  }
  const payload = await db()
  const doc = await payload.create({
    collection: 'learning-assignments',
    overrideAccess: true,
    depth: 1,
    data: { course: Number(course.id), courseTitle: course.title, audience: input.audience, departments: input.audience === 'departments' ? input.departments : [], people: input.audience === 'people' ? input.people.map(Number) : [], dueMode: input.dueMode, dueDate: input.dueMode === 'date' ? input.dueDate : null, dueDays: input.dueDays, recurMonths: input.recurMonths, minVersion: input.minVersion, note: input.note, status: 'active', createdBy: actor.email } as never,
  })
  const a = toAssignment(doc as unknown as Doc)
  const roster = await rosterOf(a)
  let told = 0
  for (const r of roster) if (await tellAssigned(a, r.person, r.standing)) told++
  await laudit({ actor, object: 'learning-assignments', objectId: a.id, objectLabel: a.courseTitle, action: 'assignment.created', to: `${a.audience === 'everyone' ? 'everyone' : a.audience === 'departments' ? a.departments.join(', ') : `${a.people.length} people`} · ${dueText(a)}`, comment: `${roster.length} reached, ${told} told` })
  return { ok: true, assignment: a, reached: roster.length, told }
}

export const setAssignmentStatus = async (a: Assignment, status: 'active' | 'closed', actor: LActor): Promise<void> => {
  if (a.status === status) return
  const payload = await db()
  await payload.update({ collection: 'learning-assignments', id: Number(a.id), overrideAccess: true, depth: 0, data: { status, closedAt: status === 'closed' ? new Date().toISOString() : null } as never })
  await laudit({ actor, object: 'learning-assignments', objectId: a.id, objectLabel: a.courseTitle, action: status === 'closed' ? 'assignment.closed' : 'assignment.reopened', from: a.status, to: status })
}

/* ---------- The team (managers) ---------- */

export type TeamRow = { person: Person; assignments: PersonAssignment[]; done: number; open: number; overdue: number; dueSoon: number }

export const teamOf = async (reports: Person[], now = new Date()): Promise<TeamRow[]> => {
  const st = await getLearningSettings()
  const out: TeamRow[] = []
  for (const person of reports) {
    const assignments = await reachingAssignments(person, st, now)
    out.push({ person, assignments, done: assignments.filter((a) => a.standing.state === 'done').length, open: assignments.filter((a) => a.standing.state !== 'done').length, overdue: assignments.filter((a) => a.standing.state === 'overdue').length, dueSoon: assignments.filter((a) => a.standing.state === 'dueSoon').length })
  }
  return out.sort((a, b) => b.overdue - a.overdue || b.dueSoon - a.dueSoon || personLabel(a.person).localeCompare(personLabel(b.person)))
}

/** The published courses that can be assigned, for the form. */
export const assignableCourses = () => listCourses({ status: 'published' })
