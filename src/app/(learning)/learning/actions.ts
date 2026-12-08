'use server'

import { redirect } from 'next/navigation'

import { signOut } from '@/auth'
import { COURSES, confirmVersion, loadAttemptFor, loadCourseFor, loadModuleFor, markRead, startAttempt, submitAttempt } from '@/lib/learning/learn'
import { LEARNING } from '@/lib/learning/model'
import { markAllRead } from '@/lib/learning/notify'
import { requireLearner } from '@/lib/learning/session'

/* The learner's moves: start and submit a test, mark a module read, confirm a new version of a course without a test, clear the
   bell. Each re-reads the session and the course on the server; the library checks the person may take it. */

const f = (form: FormData, k: string): string => String(form.get(k) ?? '').trim()
const back = (path: string, q: Record<string, string>): never => redirect(`${path}?${new URLSearchParams(q).toString()}`)

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: `${LEARNING}/sign-in` })
}

export async function startTestAction(form: FormData): Promise<void> {
  const courseId = f(form, 'courseId')
  const path = `${COURSES}/${encodeURIComponent(courseId)}`
  const me = await requireLearner(path)
  const view = await loadCourseFor(me, courseId)
  if (!view) redirect(COURSES)
  const r = await startAttempt(me, view)
  if (!r.ok) return back(path, { error: r.error })
  redirect(`${path}/test/${r.attempt.id}`)
}

export async function submitTestAction(form: FormData): Promise<void> {
  const courseId = f(form, 'courseId')
  const attemptId = f(form, 'attemptId')
  const path = `${COURSES}/${encodeURIComponent(courseId)}`
  const me = await requireLearner(`${path}/test/${encodeURIComponent(attemptId)}`)
  const found = await loadAttemptFor(me, courseId, attemptId)
  if (!found) redirect(path)
  if (found.attempt.status !== 'open') redirect(`${path}/test/${found.attempt.id}/result`)
  const r = await submitAttempt(me, found, (name) => form.getAll(name).map(String))
  if (!r.ok) return back(path, { error: r.error })
  redirect(`${path}/test/${r.attempt.id}/result`)
}

export async function markReadAction(form: FormData): Promise<void> {
  const courseId = f(form, 'courseId')
  const moduleId = f(form, 'moduleId')
  const path = `${COURSES}/${encodeURIComponent(courseId)}/${encodeURIComponent(moduleId)}`
  const me = await requireLearner(path)
  const view = await loadModuleFor(me, courseId, moduleId)
  if (!view) redirect(COURSES)
  const r = await markRead(me, view)
  if (!r.ok) return back(path, { error: r.error })
  if (r.courseComplete) back(`${COURSES}/${encodeURIComponent(courseId)}`, { ok: `Every module done: “${view.course.title}” is complete.` })
  if (view.next) redirect(`${COURSES}/${encodeURIComponent(courseId)}/${view.next.id}`)
  back(`${COURSES}/${encodeURIComponent(courseId)}`, { ok: 'Marked as read.' })
}

export async function confirmVersionAction(form: FormData): Promise<void> {
  const courseId = f(form, 'courseId')
  const path = `${COURSES}/${encodeURIComponent(courseId)}`
  const me = await requireLearner(path)
  const view = await loadCourseFor(me, courseId)
  if (!view) redirect(COURSES)
  const r = await confirmVersion(me, view)
  if (!r.ok) return back(path, { error: r.error ?? 'Not possible.' })
  back(path, { ok: `Version ${view.course.version} confirmed.` })
}

export async function markAllReadAction(): Promise<void> {
  const me = await requireLearner(`${LEARNING}/notifications`)
  await markAllRead({ email: me.email, roles: me.roles })
  redirect(`${LEARNING}/notifications`)
}
