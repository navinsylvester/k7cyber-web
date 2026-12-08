import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { DueCell, Empty, Flash, LearnTag, Strip } from '@/components/learning/Parts'
import { AttemptsLedger, ModuleList, ModulesBar } from '@/components/partner/Training'
import { certHref } from '@/lib/learning/certificates'
import { COURSES, loadCourseFor } from '@/lib/learning/learn'
import { latestCompletion } from '@/lib/learning/model'
import { requireLearner } from '@/lib/learning/session'
import { paperSize } from '@/lib/partner/training-model'
import { dmy } from '@/lib/support/format'

import { confirmVersionAction, startTestAction } from '../../actions'

export const metadata: Metadata = { title: 'Course' }

type SP = { ok?: string; error?: string }

/* One course: the modules in order with what has been watched or read, the test or the completion on the decision panel, the
   due date when it is assigned, the attempts so far. Reached only when the person may take the course; anything else is a 404. */
export default async function CoursePage({ params, searchParams }: { params: Promise<{ courseId: string }>; searchParams: Promise<SP> }) {
  const [{ courseId }, sp] = await Promise.all([params, searchParams])
  const me = await requireLearner(`${COURSES}/${courseId}`)
  const view = await loadCourseFor(me, courseId)
  if (!view) notFound()
  const { course, track, modules, progress, attempts, standing: st, rules, assignment, bank } = view
  // The paper asks the rule's count, or the whole bank when it holds fewer (the rule while the bank is still empty).
  const questions = paperSize(rules, bank) || rules.questionsPerTest
  const questionsText = `${questions} question${questions === 1 ? '' : 's'}`
  const open = attempts.find((a) => a.status === 'open')
  const finished = attempts.filter((a) => a.status !== 'open')
  const firstUndone = modules.find((m) => !st.modulesComplete.has(m.id))
  const href = (id: string) => `${COURSES}/${course.id}/${id}`
  const testCourse = course.assessment === 'test'
  const canTest = testCourse && !open && (st.state === 'testReady' || st.state === 'failed' || st.state === 'recertify')
  const last = latestCompletion(view.completions)
  const cert = view.certificates.find((c) => c.status === 'valid') ?? null
  const behind = !testCourse && last && last.courseVersion < course.version
  return (
    <section className="sheet ws g-paper">
      <div className="ws-head">
        <div className="ws-head-main">
          <span className="label muted">
            <Link className="link-u" href={COURSES}>
              Courses
            </Link>
            {track ? ` · ${track.name}` : ''}
          </span>
          <h1 className="h-util">{course.title}.</h1>
          {course.description ? <p className="lede">{course.description}</p> : null}
        </div>
        <div className="ws-actions">
          {open ? (
            <Link className="btn btn-primary" href={`${COURSES}/${course.id}/test/${open.id}`}>
              Resume the test →
            </Link>
          ) : canTest ? (
            <form action={startTestAction}>
              <input type="hidden" name="courseId" value={course.id} />
              <button className="btn btn-primary" type="submit">
                {st.state === 'recertify' ? 'Take the recertification test →' : st.state === 'failed' ? 'Take the test again →' : 'Take the test →'}
              </button>
            </form>
          ) : firstUndone ? (
            <Link className="btn btn-primary" href={href(firstUndone.id)}>
              {st.state === 'notStarted' ? 'Start the first module →' : 'Continue →'}
            </Link>
          ) : null}
        </div>
      </div>
      {sp.ok && <Flash>{sp.ok}</Flash>}
      {sp.error && <Flash kind="error">{sp.error}</Flash>}
      <Strip
        items={[
          { label: 'Modules', value: <ModulesBar modules={modules} progress={progress} rules={rules} /> },
          { label: 'State', value: <LearnTag state={st.state} /> },
          ...(assignment ? [{ label: 'Assigned', value: <DueCell a={assignment.standing} /> }] : []),
          ...(testCourse ? [{ label: 'Test', value: `${questionsText} · ${rules.timeLimitMinutes} min · pass ${rules.passMark}%` }] : [{ label: 'Assessment', value: 'No test: complete every module' }]),
          { label: 'Version', value: `v${course.version}${st.passOutdated ? ` · passed on v${st.pass?.courseVersion}` : behind ? ` · completed on v${last?.courseVersion}` : ''}` },
        ]}
      />
      <div className="phome">
        <div>
          <h2>Modules</h2>
          {modules.length ? <ModuleList modules={modules} progress={progress} rules={rules} href={(m) => href(m.id)} /> : <Empty label="Modules">No module is published on this course yet.</Empty>}
          {finished.length ? (
            <div style={{ marginTop: 'clamp(28px, 3cqw, 40px)' }}>
              <AttemptsLedger attempts={finished} href={(a) => `${COURSES}/${course.id}/test/${a.id}/result`} />
            </div>
          ) : null}
        </div>
        <aside className="ws-side">
          <div className={`decide test-box${st.state === 'testReady' || st.state === 'recertify' ? ' is-ready' : ''}`}>
            <h2>{!testCourse ? 'Completion' : st.state === 'recertify' ? 'Recertification' : 'The test'}</h2>
            {!testCourse ? (
              st.complete ? (
                <>
                  <p className="muted" style={{ margin: '0 0 12px', fontSize: 15 }}>
                    Completed on {dmy(last?.completedAt ?? null)}
                    {last ? ` (version ${last.courseVersion})` : ''}.{cert ? ' ' : ''}
                    {cert ? (
                      <>
                        Certificate <Link className="link-u" href={certHref(cert)}>{cert.number}</Link>.
                      </>
                    ) : null}
                    {behind ? ` The course is now on version ${course.version}; review the modules and confirm it.` : ''}
                  </p>
                  {behind ? (
                    <form action={confirmVersionAction}>
                      <input type="hidden" name="courseId" value={course.id} />
                      <button className="btn btn-line btn-sm" type="submit">
                        Confirm version {course.version} →
                      </button>
                    </form>
                  ) : null}
                </>
              ) : (
                <p className="muted" style={{ margin: 0, fontSize: 15 }}>
                  No test: the course is complete when every module is ({st.modulesDone} of {st.modulesTotal} so far).{course.certifying ? ' Completing it issues a certificate.' : ''}
                </p>
              )
            ) : st.state === 'recertify' ? (
              <p className="muted" style={{ margin: '0 0 12px', fontSize: 15 }}>
                Your certificate {st.certificate!.number} {st.certificate!.state === 'expiring' ? `expires on ${dmy(st.certificate!.expiresAt)}` : st.certificate!.state === 'expired' ? `expired on ${dmy(st.certificate!.expiresAt)}` : 'was revoked'}. Pass the test again to renew it.
              </p>
            ) : st.state === 'complete' ? (
              <p className="muted" style={{ margin: '0 0 12px', fontSize: 15 }}>
                Passed on {dmy(st.pass?.submittedAt ?? st.pass?.startedAt ?? null)} with {st.pass?.score ?? 0}% (version {st.pass?.courseVersion}).
                {cert ? (
                  <>
                    {' '}
                    Certificate <Link className="link-u" href={certHref(cert)}>{cert.number}</Link>
                    {cert.expiresAt ? `, valid to ${dmy(cert.expiresAt)}` : ''}.
                  </>
                ) : course.certifying ? ' Your certificate is in Certificates.' : ''}
                {st.passOutdated ? ` The course is now on version ${course.version}; your pass stands, and you may take the new version.` : ''}
              </p>
            ) : open ? (
              <p className="muted" style={{ margin: 0, fontSize: 15 }}>
                An attempt is open; its clock is running. <Link className="link-u" href={`${COURSES}/${course.id}/test/${open.id}`}>Resume it</Link>.
              </p>
            ) : st.unlock.ok ? (
              <p className="muted" style={{ margin: 0, fontSize: 15 }}>
                {questionsText} drawn from the bank, {rules.timeLimitMinutes} minutes, pass mark {rules.passMark}%. {rules.showAnswers ? 'The correct answers show after you submit.' : 'Your score shows after you submit.'}
                {st.state === 'failed' ? ` Your best so far is ${st.best?.score ?? 0}%.` : ''}
                {course.certifying ? ' Passing issues a certificate.' : ''}
              </p>
            ) : (
              <p className="muted" style={{ margin: 0, fontSize: 15 }}>
                Locked: {st.unlock.reason.replace('K7 has been told', 'L&D has been told')} The test unlocks when every module is complete.
              </p>
            )}
            {testCourse && st.state === 'complete' && st.passOutdated && !open && st.unlock.ok ? (
              <form action={startTestAction}>
                <input type="hidden" name="courseId" value={course.id} />
                <button className="btn btn-line btn-sm" type="submit">
                  Take version {course.version} →
                </button>
              </form>
            ) : null}
          </div>
          {assignment ? (
            <div>
              <h2>Assigned</h2>
              <p className="muted" style={{ margin: 0, fontSize: 15 }}>
                L&D assigned this course to you on {dmy(assignment.standing.reachedAt)}, due {dmy(assignment.standing.dueAt)}
                {assignment.assignment.recurMonths ? `, and again every ${assignment.assignment.recurMonths} months after you complete it` : ''}.{assignment.assignment.note ? ` ${assignment.assignment.note}` : ''}
              </p>
            </div>
          ) : null}
          <div>
            <h2>How completion works</h2>
            <p className="muted" style={{ margin: 0, fontSize: 15 }}>
              A video module is complete once you have watched {Math.round(rules.requiredShare * 100)}% of it: the player keeps the parts you actually watched, so skipping ahead leaves gaps. A module without a video is complete when you mark it read. You can stop and resume on any device.
            </p>
          </div>
        </aside>
      </div>
    </section>
  )
}
