import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { DeskNav } from '@/components/learning/DeskNav'
import { Empty, Field, Flash, Strip } from '@/components/learning/Parts'
import { AttemptsLedger, ContentStateTag } from '@/components/partner/Training'
import { DESK_ASSIGNMENTS } from '@/lib/learning/assignments'
import { courseHref } from '@/lib/learning/learn'
import { DESK_COURSES, deskCourseView } from '@/lib/learning/desk'
import { DESK, dueText } from '@/lib/learning/model'
import { requireLearningRole } from '@/lib/learning/session'
import { minutesText, paperText, QUESTION_TYPE_LABEL, QUESTION_TYPES } from '@/lib/partner/training-model'
import { videoRefText } from '@/lib/partner/video'
import { dmy, dmyHm } from '@/lib/support/format'

import { importQuestionsAction } from '../../actions'

export const metadata: Metadata = { title: 'Course · desk' }

type SP = { ok?: string; error?: string; lines?: string }

/* One course for L&D: its rules as the portal applies them, the modules, the bank with the rows that cannot be asked, the
   learners, the recent attempts, the assignments; the bank import on the decision panel. Editing is in the admin. */
export default async function DeskCoursePage({ params, searchParams }: { params: Promise<{ courseId: string }>; searchParams: Promise<SP> }) {
  const [{ courseId }, sp] = await Promise.all([params, searchParams])
  const me = await requireLearningRole(['learningAdmin'], `${DESK_COURSES}/${courseId}`)
  const v = await deskCourseView(courseId)
  if (!v) notFound()
  const { course, track, rules, modules, bank, learners, recent, assignments } = v
  const byType = QUESTION_TYPES.map((t) => ({ t, n: bank.filter((q) => q.type === t && q.active).length }))
  const testCourse = course.assessment === 'test'
  return (
    <>
      <DeskNav active="courses" roles={me.roles} />
      <section className="sheet ws g-paper">
        <div className="ws-head">
          <div className="ws-head-main">
            <span className="label muted">
              <Link className="link-u" href={DESK_COURSES}>
                Courses
              </Link>{' '}
              · {track ? track.name : 'no track'}
            </span>
            <h1 className="h-util">{course.title}.</h1>
            {course.description ? <p className="lede">{course.description}</p> : null}
          </div>
          <div className="ws-actions">
            <Link className="btn btn-primary" href={`/admin/collections/learning-courses/${course.id}`}>
              Edit in the admin →
            </Link>
            <Link className="link-u" href={`/admin/collections/learning-modules/create`}>
              Add a module
            </Link>
            {course.status === 'published' ? (
              <Link className="link-u" href={`${DESK_ASSIGNMENTS}/new?courseId=${course.id}`}>
                Assign it
              </Link>
            ) : null}
            {course.status === 'published' ? (
              <Link className="link-u" href={courseHref(course.id)}>
                As a learner sees it
              </Link>
            ) : null}
          </div>
        </div>
        {sp.ok && <Flash>{sp.ok}</Flash>}
        {sp.error && <Flash kind="error">{sp.error}</Flash>}
        {sp.lines ? (
          <div className="pending import-lines">
            <h2>
              <i className="pixel" aria-hidden="true" /> Rows refused
            </h2>
            <ul>
              {sp.lines.split('|').map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <Strip
          items={[
            { label: 'State', value: <ContentStateTag status={course.status} /> },
            { label: 'Version', value: `v${course.version}${course.copiedFrom ? ` · ${course.copiedFrom}` : ''}` },
            { label: 'Assessment', value: testCourse ? `${paperText(rules, v.askable)} · ${rules.timeLimitMinutes} min · pass ${rules.passMark}%` : 'No test: every module' },
            { label: 'Certificate', value: course.certifying ? (course.validityMonths === 0 ? 'Yes · no expiry' : `Yes · ${course.validityMonths ?? 'the setting’s'} months`) : 'No' },
            { label: 'Learners', value: `${learners.length} · ${learners.filter((l) => l.completion).length} completed` },
          ]}
        />
        <div className="phome">
          <div>
            <h2>Modules</h2>
            {modules.length ? (
              <div className="filed ledger">
                <span className="ftab label">
                  {modules.length} module{modules.length === 1 ? '' : 's'}
                </span>
                <div className="table-wrap">
                  <table className="dtable trn-k7">
                    <thead>
                      <tr>
                        <th scope="col">#</th>
                        <th scope="col">Module</th>
                        <th scope="col">Completes by</th>
                        <th scope="col" className="num">
                          Length
                        </th>
                        <th scope="col" className="num">
                          Files
                        </th>
                        <th scope="col">State</th>
                      </tr>
                    </thead>
                    <tbody>
                      {modules.map((m, i) => (
                        <tr className={`row${m.status !== 'published' ? ' is-off' : ''}`} key={m.id}>
                          <td className="num">{String(i + 1).padStart(2, '0')}</td>
                          <td className="title">
                            <Link href={`/admin/collections/learning-modules/${m.id}`}>{m.title}</Link>
                            {m.description ? <div className="muted lib-desc">{m.description}</div> : null}
                          </td>
                          <td className="text">{m.video ? `Watching · ${videoRefText(m.video)}` : `Marked read${m.link ? ' · link' : ''}${m.reading ? ' · reading' : ''}`}</td>
                          <td className="num">{m.video ? minutesText(m.durationSeconds) : '—'}</td>
                          <td className="num">{m.attachments.length || '—'}</td>
                          <td className="status">
                            <ContentStateTag status={m.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <Empty label="Modules">No module yet. Add one in the admin (a video, or reading, a link and files) and publish it.</Empty>
            )}

            <h2 style={{ marginTop: 'clamp(28px, 3cqw, 40px)' }}>Learners</h2>
            {learners.length ? (
              <div className="filed ledger">
                <span className="ftab label">
                  {learners.length} learner{learners.length === 1 ? '' : 's'}
                </span>
                <div className="table-wrap">
                  <table className="dtable lp-table">
                    <thead>
                      <tr>
                        <th scope="col">Who</th>
                        <th scope="col" className="num">
                          Modules
                        </th>
                        <th scope="col" className="num">
                          Attempts
                        </th>
                        <th scope="col" className="num">
                          Best
                        </th>
                        <th scope="col">Completed</th>
                        <th scope="col">Last activity</th>
                      </tr>
                    </thead>
                    <tbody>
                      {learners.map((l) => (
                        <tr className="row" key={l.personId}>
                          <td className="person">
                            <Link href={`${DESK}/people/${l.personId}`}>{l.name || l.email}</Link>
                            <span className="muted">
                              {l.email}
                              {l.department ? ` · ${l.department}` : ''}
                            </span>
                          </td>
                          <td className="num">
                            {l.modulesDone}/{l.modulesTotal}
                          </td>
                          <td className="num">{l.attempts || '—'}</td>
                          <td className="num">{l.best ? `${l.best.score ?? 0}%` : '—'}</td>
                          <td className={`text${l.completion ? ' is-won' : ''}`}>{l.completion ? `${dmy(l.completion.completedAt)} · v${l.completion.courseVersion}` : '—'}</td>
                          <td className="num">{l.lastActivity ? dmyHm(l.lastActivity) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <Empty label="Learners">Nobody has started this course yet.</Empty>
            )}
            {recent.length ? (
              <div style={{ marginTop: 'clamp(28px, 3cqw, 40px)' }}>
                <AttemptsLedger attempts={recent} href={() => '#'} label="Recent attempts" who />
              </div>
            ) : null}
          </div>
          <aside className="ws-side">
            {testCourse ? (
              <div className="decide">
                <h2>Import questions</h2>
                <p className="muted" style={{ margin: '0 0 14px', fontSize: 15 }}>
                  A CSV in the template’s columns, appended to this course’s bank. Bad rows are refused by line and the rest kept. <a className="link-u" href={`${DESK_COURSES}/template.csv`}>The template</a>.
                </p>
                <form action={importQuestionsAction} className="form-grid">
                  <input type="hidden" name="courseId" value={course.id} />
                  <Field id="csv" label="CSV file" required span>
                    <input id="csv" name="csv" type="file" accept=".csv,text/csv" required />
                  </Field>
                  <div className="form-actions span-2">
                    <button className="btn btn-primary" type="submit">
                      Import →
                    </button>
                  </div>
                </form>
              </div>
            ) : null}
            {testCourse ? (
              <div>
                <h2>The bank</h2>
                <dl className="meta-rows">
                  {byType.map((x) => (
                    <React.Fragment key={x.t}>
                      <dt>{QUESTION_TYPE_LABEL[x.t]}</dt>
                      <dd>{String(x.n).padStart(2, '0')}</dd>
                    </React.Fragment>
                  ))}
                  <dt>Cannot be asked</dt>
                  <dd className={v.invalid.length ? 'is-ending' : undefined}>{String(v.invalid.length).padStart(2, '0')}</dd>
                </dl>
                {v.invalid.length ? (
                  <ul className="bank-bad">
                    {v.invalid.slice(0, 8).map(({ q, why }) => (
                      <li key={q.id}>
                        <Link className="link-u" href={`/admin/collections/learning-questions/${q.id}`}>
                          {q.text.slice(0, 60)}
                          {q.text.length > 60 ? '…' : ''}
                        </Link>{' '}
                        <span className="muted">· {why}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <p className="more">
                  <Link className="link-u" href={`/admin/collections/learning-questions?where[course][equals]=${course.id}`}>
                    The bank in the admin →
                  </Link>
                </p>
              </div>
            ) : null}
            <div>
              <h2>Assignments</h2>
              {assignments.length ? (
                <ul className="lp-list">
                  {assignments.map((a) => (
                    <li key={a.id}>
                      <Link className="link-u" href={`${DESK_ASSIGNMENTS}/${a.id}`}>
                        {a.audience === 'everyone' ? 'Everyone' : a.audience === 'departments' ? a.departments.join(', ') : `${a.people.length} named people`}
                      </Link>{' '}
                      <span className="muted">
                        · {dueText(a)}
                        {a.status === 'closed' ? ' · closed' : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted" style={{ margin: 0, fontSize: 15 }}>
                  Not assigned.
                </p>
              )}
            </div>
          </aside>
        </div>
      </section>
    </>
  )
}
