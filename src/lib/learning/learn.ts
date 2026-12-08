import 'server-only'
import configPromise from '@payload-config'
import { randomBytes } from 'crypto'
import { getPayload, type Where } from 'payload'

import { LEARNING_DIR } from '@/collections/learning/LearningContent'
import { serveStoredFile } from '@/lib/partner/files'
import { answersFrom, applyWatched, courseRules, drawPaper, expiresAt, gradePaper, isLate, requiredShareFor, type Attempt, type CourseRules, type TrainingFile } from '@/lib/partner/training-model'
import { videoSource, type VideoSource } from '@/lib/partner/video'

import { reachingAssignments, type PersonAssignment } from './assignments'
import { laudit } from './audit'
import { issueCertificate } from './certificates'
import { bankSizes, listCourses, listModules, listQuestions, listTracks, loadCourse, loadTrack, rel } from './content'
import { allModulesDone, completedModules, currentCertByCourse, dedupeProgress, latestCompletion, learnStanding, lCertState, LEARNING, readOnlyModule, toCompletion, toLAttempt, toLCertificate, toLProgress, trackOpenTo, type Completion, type LCertificate, type LCourse, type LModule, type LProgress, type LStanding, type LTrack, type Person } from './model'
import { lnotify } from './notify'
import type { LearnerContext } from './session'
import { getLearningSettings } from './settings'

/* The learner's side (L2): which courses a person may take, where they stand, the player's progress, the module marked read, the
   test, and the completion that every other part reads (assignments, reports, certificates). Every read and write carries the
   person; a course is reached only when it is published under a published track open to the person's department, or when an
   active assignment reaches them (decision 7). */

export const COURSES = `${LEARNING}/courses`
export const courseHref = (id: string): string => `${COURSES}/${id}`
export const fileUrl = (id: string): string => `${LEARNING}/file/${id}`

const db = () => getPayload({ config: configPromise })
type Doc = Record<string, unknown>
const BIG = 5000
const now = () => new Date().toISOString()

/* ---------- The person's records ---------- */

export type Records = { progress: LProgress[]; attempts: Attempt[]; completions: Completion[]; certificates: LCertificate[] }

export const recordsOf = async (personId: string, courseIds?: string[]): Promise<Records> => {
  const payload = await db()
  if (courseIds && !courseIds.length) return { progress: [], attempts: [], completions: [], certificates: [] }
  const where = (extra?: Where): Where => ({ and: [{ person: { equals: rel(personId) } }, ...(courseIds ? [{ course: { in: courseIds.map(rel) } }] : []), ...(extra ? [extra] : [])] })
  const [p, a, c, k] = await Promise.all([
    payload.find({ collection: 'learning-progress', where: where(), limit: BIG, depth: 0, overrideAccess: true }),
    payload.find({ collection: 'learning-attempts', where: where(), limit: BIG, depth: 0, sort: '-startedAt', overrideAccess: true }),
    payload.find({ collection: 'learning-completions', where: where(), limit: BIG, depth: 0, sort: '-completedAt', overrideAccess: true }),
    payload.find({ collection: 'learning-certificates', where: where(), limit: BIG, depth: 0, sort: '-issuedAt', overrideAccess: true }),
  ])
  return { progress: dedupeProgress((p.docs as unknown as Doc[]).map(toLProgress)), attempts: (a.docs as unknown as Doc[]).map(toLAttempt), completions: (c.docs as unknown as Doc[]).map(toCompletion), certificates: (k.docs as unknown as Doc[]).map(toLCertificate) }
}

/* ---------- What a person may take ---------- */

export type CourseRow = { course: LCourse; track: LTrack | null; rules: CourseRules; modules: LModule[]; progress: LProgress[]; standing: LStanding; assignment: PersonAssignment | null }
export type Catalogue = { assigned: PersonAssignment[]; groups: { track: LTrack; rows: CourseRow[] }[]; extra: CourseRow[]; rows: CourseRow[] }

/** Decision 7: the published courses under published tracks open to the person, plus the published courses of the active
    assignments that reach them; each with where the person stands. */
export const catalogueFor = async (person: Person): Promise<Catalogue> => {
  const [tracks, assigned, settings] = await Promise.all([listTracks('published'), reachingAssignments(person), getLearningSettings()])
  const open = tracks.filter((t) => trackOpenTo(t, person))
  const assignedIds = [...new Set(assigned.map((a) => a.assignment.courseId))]
  const [byTrack, byAssignment] = await Promise.all([listCourses({ trackIds: open.map((t) => t.id), status: 'published' }), listCourses({ ids: assignedIds, status: 'published' })])
  const courses = [...byTrack, ...byAssignment.filter((c) => !byTrack.some((x) => x.id === c.id))]
  const ids = courses.map((c) => c.id)
  const [modules, recs, banks] = await Promise.all([listModules(ids), recordsOf(person.id, ids), bankSizes(ids)])
  const certs = currentCertByCourse(recs.certificates)
  const rows: CourseRow[] = courses.map((course) => {
    const rules = courseRules(course, settings.training)
    const mods = modules.filter((m) => m.courseId === course.id)
    const mine = recs.progress.filter((p) => p.courseId === course.id)
    const cert = certs.get(course.id)
    const standing = learnStanding(course, mods, mine, recs.attempts.filter((a) => a.courseId === course.id), rules, banks.get(course.id) ?? 0, recs.completions.filter((c) => c.courseId === course.id), cert ? { state: lCertState(cert, settings.certificates.reminderDays), number: cert.number, expiresAt: cert.expiresAt, id: cert.id } : null)
    const assignment = assigned.filter((a) => a.assignment.courseId === course.id).sort((a, b) => a.standing.dueAt.localeCompare(b.standing.dueAt))[0] ?? null
    return { course, track: tracks.find((t) => t.id === course.trackId) ?? null, rules, modules: mods, progress: mine, standing, assignment }
  })
  const groups = open.map((track) => ({ track, rows: rows.filter((r) => r.course.trackId === track.id) })).filter((g) => g.rows.length)
  const extra = rows.filter((r) => !open.some((t) => t.id === r.course.trackId))
  return { assigned: assigned.filter((a) => courses.some((c) => c.id === a.assignment.courseId)), groups, extra, rows }
}

/* ---------- One course ---------- */

export type CourseView = { track: LTrack | null; course: LCourse; rules: CourseRules; modules: LModule[]; progress: Map<string, LProgress>; attempts: Attempt[]; completions: Completion[]; certificates: LCertificate[]; standing: LStanding; bank: number; assignment: PersonAssignment | null }

const mayTake = async (person: Person, course: LCourse): Promise<{ track: LTrack | null; assignment: PersonAssignment | null } | null> => {
  if (course.status !== 'published') return null
  const track = await loadTrack(course.trackId)
  const assigned = (await reachingAssignments(person)).filter((a) => a.assignment.courseId === course.id).sort((a, b) => a.standing.dueAt.localeCompare(b.standing.dueAt))
  const open = track !== null && trackOpenTo(track, person)
  if (!open && !assigned.length) return null
  return { track, assignment: assigned[0] ?? null }
}

/** One course for the person: null unless they may take it. Open attempts past their time are closed on the way. */
export const loadCourseFor = async (me: LearnerContext, courseId: string): Promise<CourseView | null> => {
  const course = await loadCourse(courseId)
  if (!course) return null
  const may = await mayTake(me.person, course)
  if (!may) return null
  const [modules, recs, banks, settings] = await Promise.all([listModules([course.id]), recordsOf(me.person.id, [course.id]), bankSizes([course.id]), getLearningSettings()])
  const rules = courseRules(course, settings.training)
  const attempts: Attempt[] = []
  for (const a of recs.attempts) attempts.push(a.status === 'open' && isLate(a, new Date()) ? await finalise(me, a, a.answers, new Date(), course, may.track) : a)
  const fresh = attempts.some((a, i) => a !== recs.attempts[i]) ? await recordsOf(me.person.id, [course.id]) : recs
  const cert = currentCertByCourse(fresh.certificates).get(course.id)
  const bank = banks.get(course.id) ?? 0
  const standing = learnStanding(course, modules, fresh.progress, attempts, rules, bank, fresh.completions, cert ? { state: lCertState(cert, settings.certificates.reminderDays), number: cert.number, expiresAt: cert.expiresAt, id: cert.id } : null)
  return { track: may.track, course, rules, modules, progress: new Map(fresh.progress.map((p) => [p.moduleId, p])), attempts, completions: fresh.completions, certificates: fresh.certificates, standing, bank, assignment: may.assignment }
}

export type ModuleView = CourseView & { module: LModule; mine: LProgress | null; required: number; source: VideoSource | null; prev: LModule | null; next: LModule | null; index: number; readOnly: boolean }

export const loadModuleFor = async (me: LearnerContext, courseId: string, moduleId: string): Promise<ModuleView | null> => {
  const view = await loadCourseFor(me, courseId)
  if (!view) return null
  const index = view.modules.findIndex((m) => m.id === moduleId)
  if (index < 0) return null
  const mod = view.modules[index]!
  return { ...view, module: mod, mine: view.progress.get(mod.id) ?? null, required: requiredShareFor(mod, view.rules), source: mod.video ? videoSource(mod.video, fileUrl) : null, prev: view.modules[index - 1] ?? null, next: view.modules[index + 1] ?? null, index, readOnly: readOnlyModule(mod) }
}

/** A file the person may read: referenced by a published module of a course they may take. */
export const learningFileFor = async (me: LearnerContext, fileId: string): Promise<TrainingFile | null> => {
  if (!/^\d+$/.test(fileId)) return null
  const cat = await catalogueFor(me.person)
  for (const r of cat.rows)
    for (const m of r.modules) {
      if (m.video?.provider === 'file' && m.video.fileId === fileId) return { id: fileId, name: m.video.name, mime: m.video.mime, size: 0 }
      const a = m.attachments.find((f) => f.id === fileId)
      if (a) return a
    }
  return null
}

export const serveLearningFile = (file: { name: string; mime: string }, req: Request, o: { inline?: boolean } = {}): Response => serveStoredFile(LEARNING_DIR, file, req, o)

/* ---------- Completion (decision 8) ---------- */

/** Writes the completion row, tells the person, and issues the certificate on a certifying course. */
const complete = async (me: LearnerContext, course: LCourse, track: LTrack | null, via: 'test' | 'modules', attempt: Attempt | null): Promise<Completion> => {
  const payload = await db()
  const doc = await payload.create({ collection: 'learning-completions', overrideAccess: true, depth: 0, data: { person: Number(me.person.id), course: Number(course.id), courseVersion: course.version, completedAt: now(), via, attempt: attempt ? Number(attempt.id) : null, score: attempt?.score ?? null } as never })
  const done = toCompletion(doc as unknown as Doc)
  await laudit({ actor: me.actor, object: 'learning-courses', objectId: course.id, objectLabel: course.title, action: via === 'test' ? 'course.passed' : 'course.completed', to: attempt ? `${attempt.score}%` : 'every module', personEmail: me.email, comment: `version ${course.version}` })
  let certNote = ''
  if (course.certifying) {
    const cert = await issueCertificate(me.person, { course, track, attempt }).catch((e) => {
      console.error(`[learning] certificate for ${me.email} on course ${course.id}: ${(e as Error).message}`)
      return null
    })
    if (cert) certNote = ` Your certificate ${cert.number} is in Certificates and on its way by email.`
  }
  if (!certNote) await lnotify({ event: via === 'test' ? 'course.passed' : 'course.completed', subject: via === 'test' ? `${course.title}: passed with ${attempt?.score ?? 0}%` : `${course.title}: complete`, body: via === 'test' ? `You passed “${course.title}” with ${attempt?.score ?? 0}% (${attempt?.correct} of ${attempt?.total}, pass mark ${attempt?.passMark}%).` : `You completed every module of “${course.title}”.`, href: courseHref(course.id), to: { kind: 'person', email: me.email, name: me.name }, email: false })
  return done
}

/** A course without a test: complete once every published module is, unless a completion on this version already stands. */
const maybeCompleteWithoutTest = async (me: LearnerContext, view: CourseView, done: Set<string>): Promise<boolean> => {
  if (view.course.assessment !== 'none' || !allModulesDone(view.modules, done)) return false
  if (view.completions.some((c) => c.courseVersion >= view.course.version)) return false
  // A completion on an earlier version stands; a new version is confirmed with *Confirm the new version*, not by a module tick.
  if (view.completions.length) return false
  await complete(me, view.course, view.track, 'modules', null)
  return true
}

/** *Confirm the new version* on a course without a test that the person completed on an earlier version. */
export const confirmVersion = async (me: LearnerContext, view: CourseView): Promise<{ ok: boolean; error?: string }> => {
  if (view.course.assessment !== 'none') return { ok: false, error: 'This course has a test; take it to complete the new version.' }
  const latest = latestCompletion(view.completions)
  if (!latest) return { ok: false, error: 'Complete the modules first.' }
  if (latest.courseVersion >= view.course.version) return { ok: false, error: 'You have completed this version already.' }
  if (!allModulesDone(view.modules, completedModules(view.modules, [...view.progress.values()], view.rules))) return { ok: false, error: 'Every module must be complete.' }
  await complete(me, view.course, view.track, 'modules', null)
  return { ok: true }
}

/* ---------- Progress ---------- */

export type ProgressResult = { ok: true; share: number; complete: boolean; watched: number; duration: number; courseComplete: boolean } | { ok: false; error: string }

/** The player's post (the partner rule): ranges merged, the duration learnt, completion once. */
export const recordProgress = async (me: LearnerContext, courseId: string, moduleId: string, posted: { ranges: unknown; duration?: unknown; position?: unknown }, retry = true): Promise<ProgressResult> => {
  const view = await loadModuleFor(me, courseId, moduleId)
  if (!view) return { ok: false, error: 'Not a module you can take.' }
  if (!view.module.video) return { ok: false, error: 'This module has no video.' }
  const prev = view.mine
  const next = applyWatched(prev, posted, view.required)
  const payload = await db()
  const first = next.complete && !prev?.completedAt
  const data = { ranges: next.ranges, duration: next.duration, watched: next.watched, share: next.share, lastPosition: next.lastPosition, courseVersion: view.course.version, ...(first ? { completedAt: now(), via: 'watched' } : {}) }
  if (prev) await payload.update({ collection: 'learning-progress', id: Number(prev.id), overrideAccess: true, depth: 0, data: data as never })
  else {
    try {
      await payload.create({ collection: 'learning-progress', overrideAccess: true, depth: 0, data: { ...data, person: Number(me.person.id), module: Number(view.module.id), course: Number(view.course.id) } as never })
    } catch (e) {
      // Another post made the row first (the unique person × module index refused this one): merge into it once.
      if (retry) return recordProgress(me, courseId, moduleId, posted, false)
      throw e
    }
  }
  if (view.module.durationSeconds === null && next.duration > 0) await payload.update({ collection: 'learning-modules', id: Number(view.module.id), overrideAccess: true, depth: 0, data: { durationSeconds: Math.round(next.duration) } }).catch(() => null)
  let courseComplete = false
  if (first) {
    await laudit({ actor: me.actor, object: 'learning-modules', objectId: view.module.id, objectLabel: `${view.course.title} · ${view.module.title}`, action: 'module.completed', to: `${Math.round(next.share * 100)}% watched`, personEmail: me.email })
    const done = completedModules(view.modules, [...view.progress.values()], view.rules)
    done.add(view.module.id)
    courseComplete = await maybeCompleteWithoutTest(me, view, done)
    if (!courseComplete && view.course.assessment === 'test' && view.bank === 0 && allModulesDone(view.modules, done)) await lnotify({ event: 'bank.empty', key: `bank-empty:${view.course.id}:${me.person.id}`, subject: `No test for ${view.course.title}`, body: `${me.name} has completed every module of “${view.course.title}”, and its question bank has no askable question. Add questions in the admin or import a CSV on the learning desk.`, href: `${LEARNING}/desk/courses/${view.course.id}`, to: { kind: 'staff', role: 'learningAdmin' } })
  }
  return { ok: true, share: next.share, complete: next.complete, watched: next.watched, duration: next.duration, courseComplete }
}

/** Decision 8: a module without a playable video is completed by the learner's word. */
export const markRead = async (me: LearnerContext, view: ModuleView): Promise<{ ok: true; courseComplete: boolean } | { ok: false; error: string }> => {
  if (!view.readOnly) return { ok: false, error: 'This module completes when its video is watched.' }
  if (view.mine?.completedAt) return { ok: true, courseComplete: false }
  const payload = await db()
  const data = { completedAt: now(), via: 'read', share: 1, courseVersion: view.course.version }
  if (view.mine) await payload.update({ collection: 'learning-progress', id: Number(view.mine.id), overrideAccess: true, depth: 0, data: data as never })
  else {
    try {
      await payload.create({ collection: 'learning-progress', overrideAccess: true, depth: 0, data: { ...data, person: Number(me.person.id), module: Number(view.module.id), course: Number(view.course.id), ranges: [], duration: 0, watched: 0, lastPosition: 0 } as never })
    } catch (e) {
      const again = await payload.find({ collection: 'learning-progress', where: { and: [{ person: { equals: Number(me.person.id) } }, { module: { equals: Number(view.module.id) } }] }, limit: 1, depth: 0, overrideAccess: true })
      if (!again.docs[0]) throw e
      await payload.update({ collection: 'learning-progress', id: Number(again.docs[0].id), overrideAccess: true, depth: 0, data: data as never })
    }
  }
  await laudit({ actor: me.actor, object: 'learning-modules', objectId: view.module.id, objectLabel: `${view.course.title} · ${view.module.title}`, action: 'module.read', personEmail: me.email })
  const done = completedModules(view.modules, [...view.progress.values()], view.rules)
  done.add(view.module.id)
  const courseComplete = await maybeCompleteWithoutTest(me, view, done)
  return { ok: true, courseComplete }
}

/* ---------- The test ---------- */

export type AttemptMove = { ok: true; attempt: Attempt } | { ok: false; error: string }

export const startAttempt = async (me: LearnerContext, view: CourseView): Promise<AttemptMove> => {
  if (view.course.assessment !== 'test') return { ok: false, error: 'This course has no test.' }
  const open = view.attempts.find((a) => a.status === 'open')
  if (open) return { ok: true, attempt: open }
  if (!view.standing.unlock.ok) return { ok: false, error: view.standing.unlock.reason }
  const bank = await listQuestions([view.course.id])
  const seed = `${me.person.id}:${view.course.id}:${Date.now()}:${randomBytes(6).toString('hex')}`
  const paper = drawPaper(bank, view.rules.questionsPerTest, seed)
  if (!paper.length) return { ok: false, error: 'The test for this course is not ready yet.' }
  const startedAt = new Date()
  const payload = await db()
  const doc = await payload.create({
    collection: 'learning-attempts',
    overrideAccess: true,
    depth: 0,
    data: { person: Number(me.person.id), personName: me.name, course: Number(view.course.id), courseVersion: view.course.version, status: 'open', startedAt: startedAt.toISOString(), expiresAt: expiresAt(startedAt, view.rules.timeLimitMinutes), seed, paper, answers: {}, total: paper.length, correct: 0, passMark: view.rules.passMark, showAnswers: view.rules.showAnswers, passed: false } as never,
  })
  const attempt = toLAttempt(doc as unknown as Doc)
  await laudit({ actor: me.actor, object: 'learning-attempts', objectId: attempt.id, objectLabel: view.course.title, action: 'test.started', to: `${paper.length} questions · ${view.rules.timeLimitMinutes} min`, personEmail: me.email })
  return { ok: true, attempt }
}

export const loadAttemptFor = async (me: LearnerContext, courseId: string, attemptId: string): Promise<{ view: CourseView; attempt: Attempt } | null> => {
  if (!/^\d+$/.test(attemptId)) return null
  const view = await loadCourseFor(me, courseId)
  if (!view) return null
  const attempt = view.attempts.find((a) => a.id === attemptId && a.userId === me.person.id) ?? null
  return attempt ? { view, attempt } : null
}

const finalise = async (me: LearnerContext, a: Attempt, answers: Record<string, string[]>, at: Date, course: LCourse, track: LTrack | null): Promise<Attempt> => {
  const late = isLate(a, at)
  const grade = gradePaper(a.paper, answers, a.passMark)
  const payload = await db()
  const doc = await payload.update({ collection: 'learning-attempts', id: Number(a.id), overrideAccess: true, depth: 0, data: { status: late ? 'expired' : 'submitted', submittedAt: at.toISOString(), answers, score: grade.score, correct: grade.correct, total: grade.total, passed: grade.passed } as never })
  const done = toLAttempt(doc as unknown as Doc)
  await laudit({ actor: me.actor, object: 'learning-attempts', objectId: done.id, objectLabel: course.title, action: late ? 'test.expired' : 'test.submitted', to: `${grade.score}% · ${grade.passed ? 'passed' : 'not passed'}`, personEmail: me.email, comment: `${grade.correct} of ${grade.total} · version ${a.courseVersion}` })
  if (grade.passed) await complete(me, course, track, 'test', done)
  return done
}

export const submitAttempt = async (me: LearnerContext, found: { view: CourseView; attempt: Attempt }, get: (name: string) => string[]): Promise<AttemptMove> => {
  const { view, attempt } = found
  if (attempt.status !== 'open') return { ok: false, error: 'This attempt is already submitted.' }
  return { ok: true, attempt: await finalise(me, attempt, answersFrom(attempt.paper, get), new Date(), view.course, view.track) }
}

/* ---------- Counts for the home ---------- */

export type HomeCounts = { courses: number; complete: number; inProgress: number; overdue: number; dueSoon: number; due: number; certificates: number }

export const homeCounts = (cat: Catalogue, certs: LCertificate[], reminderDays: number[]): HomeCounts => ({
  courses: cat.rows.length,
  complete: cat.rows.filter((r) => r.standing.complete).length,
  inProgress: cat.rows.filter((r) => !r.standing.complete && r.standing.state !== 'notStarted').length,
  overdue: cat.assigned.filter((a) => a.standing.state === 'overdue').length,
  dueSoon: cat.assigned.filter((a) => a.standing.state === 'dueSoon').length,
  due: cat.assigned.filter((a) => a.standing.state === 'due').length,
  certificates: certs.filter((c) => ['valid', 'expiring'].includes(lCertState(c, reminderDays))).length,
})

export { courseRules }
