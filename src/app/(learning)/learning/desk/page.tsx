import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { DeskNav } from '@/components/learning/DeskNav'
import { Counter, Flash, StaffRoleTags, Strip } from '@/components/learning/Parts'
import { assignmentSummaries, DESK_ASSIGNMENTS } from '@/lib/learning/assignments'
import { auditRows } from '@/lib/learning/audit'
import { DESK_CERTIFICATES } from '@/lib/learning/certificates'
import { DESK_COURSES, deskCounts } from '@/lib/learning/desk'
import { DESK } from '@/lib/learning/model'
import { isAdmin, requireLearningRole } from '@/lib/learning/session'
import { dmyHm } from '@/lib/support/format'

import { runSweepAction } from './actions'

export const metadata: Metadata = { title: 'Learning desk' }

/* The learning desk's home (L&D): the counters, the assignments that need attention, the latest from the trail, the sweep. */
export default async function DeskHome({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams
  const me = await requireLearningRole(['learningAdmin', 'learningReporter'], DESK)
  const [counts, summaries, trail] = await Promise.all([deskCounts(), assignmentSummaries('active'), auditRows({}, 12)])
  const overdue = summaries.reduce((t, s) => t + s.overdue, 0)
  return (
    <>
      <DeskNav active="home" roles={me.roles} />
      <section className="sheet ws g-paper">
        <div className="ws-head">
          <div className="ws-head-main">
            <span className="label muted">K7 Learning · desk</span>
            <h1 className="h-util">The learning desk.</h1>
            <p className="lede">What L&D runs: the courses (written in the admin), who must take what by when, the directory from HR, certificates and the reports.</p>
          </div>
          <div className="ws-actions">
            {isAdmin(me) ? (
              <>
                <Link className="btn btn-primary" href={`${DESK_ASSIGNMENTS}/new`}>
                  Assign a course →
                </Link>
                <form action={runSweepAction}>
                  <input type="hidden" name="back" value={DESK} />
                  <button className="btn btn-line btn-sm" type="submit">
                    Run the sweep
                  </button>
                </form>
              </>
            ) : null}
          </div>
        </div>
        {sp.ok && <Flash>{sp.ok}</Flash>}
        {sp.error && <Flash kind="error">{sp.error}</Flash>}
        <Strip items={[{ label: 'Signed in as', value: me.email }, { label: 'Your roles', value: <StaffRoleTags roles={me.roles} /> }]} />
        <div className="kpis" style={{ margin: 'clamp(24px, 3cqw, 32px) 0 clamp(32px, 4cqw, 48px)' }}>
          <Counter label="Overdue (people × courses)" n={overdue} href={`${DESK}/reports`} signal />
          <Counter label="Active assignments" n={counts.assignments} href={DESK_ASSIGNMENTS} />
          <Counter label="People" n={counts.people} href={`${DESK}/people`} />
          <Counter label="No department" n={counts.noDepartment} href={`${DESK}/people?department=—`} signal />
          <Counter label="Courses published" n={counts.published} href={DESK_COURSES} />
          <Counter label="Tests without a bank" n={counts.banksEmpty} href={DESK_COURSES} signal />
          <Counter label="Completions, 30 days" n={counts.completions30} href={`${DESK}/reports`} />
          <Counter label="Certificates expiring" n={counts.certsExpiring} href={`${DESK_CERTIFICATES}?view=expiring`} />
        </div>
        <div className="phome">
          <div>
            <h2>Assignments</h2>
            <div className="filed ledger">
              <span className="ftab label">
                Active <span className="muted">· {String(summaries.length).padStart(2, '0')}</span>
              </span>
              <div className="table-wrap">
                <table className="dtable lp-table">
                  <thead>
                    <tr>
                      <th scope="col">Course</th>
                      <th scope="col" className="num">
                        Reached
                      </th>
                      <th scope="col" className="num">
                        Done
                      </th>
                      <th scope="col" className="num">
                        Overdue
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {summaries.map((s) => (
                      <tr className="row" key={s.assignment.id}>
                        <td className="title">
                          <Link href={`${DESK_ASSIGNMENTS}/${s.assignment.id}`}>{s.assignment.courseTitle}</Link>
                        </td>
                        <td className="num">{s.reached}</td>
                        <td className="num">{s.done}</td>
                        <td className="num">{s.overdue ? <strong style={{ color: 'var(--acc)' }}>{s.overdue}</strong> : '—'}</td>
                      </tr>
                    ))}
                    {summaries.length === 0 ? (
                      <tr className="row">
                        <td colSpan={4} className="muted">
                          Nothing is assigned yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <aside className="ws-side">
            <div>
              <h2>Latest</h2>
              <ol className="ntf">
                {trail.map((t) => (
                  <li key={t.id}>
                    <span className="ntf-when">{dmyHm(t.at)}</span>
                    <div className="ntf-body">
                      <strong>
                        {t.action} · {t.objectLabel}
                      </strong>
                      <p>
                        {t.actorName || t.actorEmail || 'Portal'}
                        {t.to ? ` → ${t.to}` : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </aside>
        </div>
      </section>
    </>
  )
}
