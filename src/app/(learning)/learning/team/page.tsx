import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { Counter, Empty, PersonCell } from '@/components/learning/Parts'
import { teamOf } from '@/lib/learning/assignments'
import { LEARNING } from '@/lib/learning/model'
import { requireManager } from '@/lib/learning/session'
import { dmy } from '@/lib/support/format'

export const metadata: Metadata = { title: 'Your team' }

/* The manager's view (decision 3): the direct reports (people whose manager in the directory is this person), each with what is
   assigned to them, done, due soon and overdue; the most pressing first. A report's own record is one click on. */
export default async function TeamPage() {
  const me = await requireManager(`${LEARNING}/team`)
  const team = await teamOf(me.reports)
  const total = { open: team.reduce((t, r) => t + r.open, 0), overdue: team.reduce((t, r) => t + r.overdue, 0), dueSoon: team.reduce((t, r) => t + r.dueSoon, 0), done: team.reduce((t, r) => t + r.done, 0) }
  return (
    <section className="sheet ws g-paper">
      <div className="ws-head">
        <div className="ws-head-main">
          <span className="label muted">K7 Learning · your team</span>
          <h1 className="h-util">Your team’s learning.</h1>
          <p className="lede">The {team.length} {team.length === 1 ? 'person' : 'people'} who report to you, with the training L&D has assigned to them. You are told when someone goes overdue. The reporting line comes from the HR export; tell L&D if it is wrong.</p>
        </div>
      </div>
      <div className="kpis" style={{ marginBottom: 'clamp(32px, 4cqw, 48px)' }}>
        <Counter label="Overdue" n={total.overdue} signal />
        <Counter label="Due soon" n={total.dueSoon} />
        <Counter label="Open assignments" n={total.open} />
        <Counter label="Done" n={total.done} />
      </div>
      {team.length === 0 ? (
        <Empty label="Team">Nobody reports to you in the directory.</Empty>
      ) : (
        <div className="filed ledger">
          <span className="ftab label">
            Direct reports <span className="muted">· {String(team.length).padStart(2, '0')}</span>
          </span>
          <div className="table-wrap">
            <table className="dtable lp-table">
              <thead>
                <tr>
                  <th scope="col">Person</th>
                  <th scope="col">Designation</th>
                  <th scope="col" className="num">
                    Overdue
                  </th>
                  <th scope="col" className="num">
                    Due soon
                  </th>
                  <th scope="col" className="num">
                    Done
                  </th>
                  <th scope="col">Next due</th>
                </tr>
              </thead>
              <tbody>
                {team.map((r) => {
                  const next = r.assignments.find((a) => a.standing.state !== 'done')
                  return (
                    <tr className="row" key={r.person.id}>
                      <PersonCell p={r.person} href={`${LEARNING}/team/${r.person.id}`} />
                      <td className="text">{r.person.designation || <span className="muted">—</span>}</td>
                      <td className="num">{r.overdue ? <strong style={{ color: 'var(--acc)' }}>{String(r.overdue).padStart(2, '0')}</strong> : '—'}</td>
                      <td className="num">{r.dueSoon ? String(r.dueSoon).padStart(2, '0') : '—'}</td>
                      <td className="num">
                        {String(r.done).padStart(2, '0')}/{String(r.assignments.length).padStart(2, '0')}
                      </td>
                      <td className="text">{next ? `${next.assignment.courseTitle} · ${dmy(next.standing.dueAt)}` : <span className="muted">Nothing open</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <p className="more">
        <Link className="link-u" href={LEARNING}>
          Your own learning
        </Link>
      </p>
    </section>
  )
}
