import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { DeskNav } from '@/components/learning/DeskNav'
import { ComplianceBar, Flash } from '@/components/learning/Parts'
import { assignmentSummaries, DESK_ASSIGNMENTS } from '@/lib/learning/assignments'
import { AUDIENCE_LABEL, dueText } from '@/lib/learning/model'
import { requireLearningRole } from '@/lib/learning/session'
import { dmy } from '@/lib/support/format'

export const metadata: Metadata = { title: 'Assignments · desk' }

/* The assignments (decision 3): every assignment in the view with whom it reaches, when it is due and how far the people are. */
export default async function DeskAssignments({ searchParams }: { searchParams: Promise<{ view?: string; ok?: string; error?: string }> }) {
  const sp = await searchParams
  const me = await requireLearningRole(['learningAdmin'], DESK_ASSIGNMENTS)
  const view = sp.view === 'closed' ? 'closed' : sp.view === 'all' ? 'all' : 'active'
  const rows = await assignmentSummaries(view)
  return (
    <>
      <DeskNav active="assignments" roles={me.roles} />
      <section className="sheet ws g-paper">
        <div className="ws-head">
          <div className="ws-head-main">
            <span className="label muted">Learning desk · assignments</span>
            <h1 className="h-util">Who must take what, by when.</h1>
            <p className="lede">An assignment reaches everyone, departments or named people, and is due on a date or within a number of days of reaching each person, so new joiners get their own date. The people it reaches are told at once; the daily sweep tells them again when it is due soon or overdue, and tells their manager when it is overdue.</p>
          </div>
          <div className="ws-actions">
            <Link className="btn btn-primary" href={`${DESK_ASSIGNMENTS}/new`}>
              Assign a course →
            </Link>
          </div>
        </div>
        {sp.ok && <Flash>{sp.ok}</Flash>}
        {sp.error && <Flash kind="error">{sp.error}</Flash>}
        <form className="views" action={DESK_ASSIGNMENTS} method="get">
          <div className="seg-choice" role="group" aria-label="View">
            {[
              { key: 'active', label: 'Active' },
              { key: 'closed', label: 'Closed' },
              { key: 'all', label: 'All' },
            ].map((v) => (
              <label key={v.key}>
                <input type="radio" name="view" value={v.key} defaultChecked={view === v.key} />
                {v.label}
              </label>
            ))}
          </div>
          <button className="btn btn-line btn-sm" type="submit">
            Show
          </button>
        </form>
        <div className="filed ledger">
          <span className="ftab label">
            Assignments <span className="muted">· {String(rows.length).padStart(2, '0')}</span>
          </span>
          <div className="table-wrap">
            <table className="dtable lp-table">
              <thead>
                <tr>
                  <th scope="col">Course</th>
                  <th scope="col">Reaches</th>
                  <th scope="col">Due</th>
                  <th scope="col">Done</th>
                  <th scope="col" className="num">
                    Overdue
                  </th>
                  <th scope="col">Made</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr className={`row${r.assignment.status === 'closed' ? ' is-off' : ''}`} key={r.assignment.id}>
                    <td className="title">
                      <Link href={`${DESK_ASSIGNMENTS}/${r.assignment.id}`}>{r.assignment.courseTitle}</Link>
                      {r.assignment.note ? <div className="muted lib-desc">{r.assignment.note}</div> : null}
                    </td>
                    <td className="text">
                      {r.assignment.audience === 'everyone' ? 'Everyone' : r.assignment.audience === 'departments' ? r.assignment.departments.join(', ') : `${r.assignment.people.length} named`}
                      <div className="muted mono-note">
                        {AUDIENCE_LABEL[r.assignment.audience]} · {r.reached} {r.reached === 1 ? 'person' : 'people'}
                      </div>
                    </td>
                    <td className="text">{dueText(r.assignment)}</td>
                    <td className="text">
                      <ComplianceBar row={{ reached: r.reached, done: r.done, overdue: r.overdue, rate: r.reached ? Math.round((r.done / r.reached) * 100) : null }} />
                    </td>
                    <td className="num">{r.overdue ? <strong style={{ color: 'var(--acc)' }}>{r.overdue}</strong> : '—'}</td>
                    <td className="num">{dmy(r.assignment.createdAt)}</td>
                  </tr>
                ))}
                {rows.length === 0 ? (
                  <tr className="row">
                    <td colSpan={6} className="muted">
                      Nothing in this view.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  )
}
