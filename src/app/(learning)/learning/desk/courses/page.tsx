import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { DeskNav } from '@/components/learning/DeskNav'
import { Field, Flash, Options } from '@/components/learning/Parts'
import { ContentStateTag } from '@/components/partner/Training'
import { listTracks } from '@/lib/learning/content'
import { partnerCourseChoices } from '@/lib/learning/copy'
import { courseLedger, DESK_COURSES } from '@/lib/learning/desk'
import { requireLearningRole } from '@/lib/learning/session'

import { copyPartnerCourseAction } from '../actions'

export const metadata: Metadata = { title: 'Courses · desk' }

/* The course ledger (L2): every course in every state with its content and its learners' numbers; the copy from the partner
   catalogue (decision 1) on the side. Content is written in /admin by a learning editor. */
export default async function DeskCourses({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams
  const me = await requireLearningRole(['learningAdmin'], DESK_COURSES)
  const [rows, tracks, partner] = await Promise.all([courseLedger(), listTracks('all'), partnerCourseChoices()])
  return (
    <>
      <DeskNav active="courses" roles={me.roles} />
      <section className="sheet ws g-paper">
        <div className="ws-head">
          <div className="ws-head-main">
            <span className="label muted">Learning desk · courses</span>
            <h1 className="h-util">Courses.</h1>
            <p className="lede">Tracks, courses, modules and question banks are written in the admin by a learning editor (the Payload role “Learning editor”). Here: each course’s numbers, its bank import, and the copy of a partner course.</p>
          </div>
          <div className="ws-actions">
            <Link className="btn btn-primary" href="/admin/collections/learning-courses/create">
              New course in the admin →
            </Link>
            <Link className="link-u" href="/admin/collections/learning-tracks">
              Tracks
            </Link>
          </div>
        </div>
        {sp.ok && <Flash>{sp.ok}</Flash>}
        {sp.error && <Flash kind="error">{sp.error}</Flash>}
        <div className="phome">
          <div>
            <div className="filed ledger">
              <span className="ftab label">
                Courses <span className="muted">· {String(rows.length).padStart(2, '0')}</span>
              </span>
              <div className="table-wrap">
                <table className="dtable lp-table">
                  <thead>
                    <tr>
                      <th scope="col">Course</th>
                      <th scope="col">State</th>
                      <th scope="col" className="num">
                        Modules
                      </th>
                      <th scope="col" className="num">
                        Bank
                      </th>
                      <th scope="col" className="num">
                        Learners
                      </th>
                      <th scope="col" className="num">
                        Completed
                      </th>
                      <th scope="col" className="num">
                        Pass rate
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr className="row" key={r.course.id}>
                        <td className="title">
                          <Link href={`${DESK_COURSES}/${r.course.id}`}>{r.course.title}</Link>
                          <div className="muted mono-note">
                            {r.track?.name ?? 'no track'} · v{r.course.version}
                            {r.course.assessment === 'none' ? ' · no test' : ''}
                            {r.course.certifying ? ' · certificate' : ''}
                            {r.assignments ? ` · assigned ×${r.assignments}` : ''}
                          </div>
                        </td>
                        <td className="status">
                          <ContentStateTag status={r.course.status} />
                        </td>
                        <td className="num">
                          {r.modules}
                          {r.modulesDraft ? <span className="muted"> +{r.modulesDraft}</span> : null}
                        </td>
                        <td className="num">{r.course.assessment === 'none' ? <span className="muted">—</span> : r.bank ? r.bank : <strong style={{ color: 'var(--acc)' }}>0</strong>}</td>
                        <td className="num">{r.learners}</td>
                        <td className="num">{r.completed}</td>
                        <td className="num">{r.passRate === null ? '—' : `${r.passRate}%`}</td>
                      </tr>
                    ))}
                    {rows.length === 0 ? (
                      <tr className="row">
                        <td colSpan={7} className="muted">
                          No course yet. Make a track, then a course, in the admin, or copy a partner course.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <aside className="ws-side">
            <div className="decide">
              <h2>Copy a partner course</h2>
              <p className="muted" style={{ margin: '0 0 14px', fontSize: 15 }}>
                The partner course’s modules, files and question bank become a draft employee course under the track you choose. The partner course is not changed; the two are separate from then on.
              </p>
              {tracks.length ? (
                <form action={copyPartnerCourseAction} className="form-grid">
                  <Field label="Partner course" id="partnerCourseId" select span>
                    <select id="partnerCourseId" name="partnerCourseId" required defaultValue="">
                      <Options empty="Choose…" items={partner.map((p) => ({ value: p.id, label: `${p.title} · ${p.trackName} · ${p.modules} modules, ${p.questions} questions${p.status !== 'published' ? ` · ${p.status}` : ''}` }))} />
                    </select>
                  </Field>
                  <Field label="Under the track" id="trackId" select span>
                    <select id="trackId" name="trackId" required defaultValue="">
                      <Options empty="Choose…" items={tracks.map((t) => ({ value: t.id, label: `${t.name}${t.status !== 'published' ? ` · ${t.status}` : ''}` }))} />
                    </select>
                  </Field>
                  <div className="form-actions span-2">
                    <button className="btn btn-line" type="submit">
                      Copy as a draft →
                    </button>
                  </div>
                </form>
              ) : (
                <p className="muted" style={{ margin: 0, fontSize: 15 }}>
                  Make a track in the admin first; the copy is filed under one.
                </p>
              )}
            </div>
          </aside>
        </div>
      </section>
    </>
  )
}
