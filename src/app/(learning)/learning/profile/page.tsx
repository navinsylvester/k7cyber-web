import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { AssignedLedger, StaffRoleTags, Strip } from '@/components/learning/Parts'
import { reachingAssignments } from '@/lib/learning/assignments'
import { personRecord } from '@/lib/learning/desk'
import { courseHref } from '@/lib/learning/learn'
import { LEARNING } from '@/lib/learning/model'
import { requireLearner } from '@/lib/learning/session'
import { dmy } from '@/lib/support/format'

export const metadata: Metadata = { title: 'Your record' }

/* The person's own record: the facts L&D holds (from the HR export), what is assigned, what they have completed. The facts are
   not edited here: the directory follows HR. */
export default async function ProfilePage() {
  const me = await requireLearner(`${LEARNING}/profile`)
  const [assigned, record] = await Promise.all([reachingAssignments(me.person), personRecord(me.person)])
  const p = me.person
  return (
    <section className="sheet ws g-paper">
      <div className="ws-head">
        <div className="ws-head-main">
          <span className="label muted">K7 Learning · your record</span>
          <h1 className="h-util">{p.name || p.email}.</h1>
          <p className="lede">What K7 Learning holds about you, from the HR export. If your department or manager is wrong, tell L&D: the courses you see and who is told when something is overdue follow them.</p>
        </div>
      </div>
      <Strip
        items={[
          { label: 'Department', value: p.department || 'Not on record' },
          { label: 'Designation', value: p.designation || '—' },
          { label: 'Manager', value: p.managerEmail || '—' },
          { label: 'Employee ID', value: p.employeeId || '—' },
          { label: 'Your roles', value: <StaffRoleTags roles={me.roles} /> },
        ]}
      />
      <div className="phome">
        <div>
          <AssignedLedger label="Assigned to you" rows={assigned} href={(a) => courseHref(a.assignment.courseId)} />
          <div style={{ marginTop: 'clamp(28px, 3cqw, 40px)' }}>
            <div className="filed ledger">
              <span className="ftab label">
                Completed <span className="muted">· {String(record.completions.length).padStart(2, '0')}</span>
              </span>
              <div className="table-wrap">
                <table className="dtable lp-table">
                  <thead>
                    <tr>
                      <th scope="col">Course</th>
                      <th scope="col">How</th>
                      <th scope="col" className="num">
                        Version
                      </th>
                      <th scope="col">Completed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {record.completions.map((c) => (
                      <tr className="row" key={c.id}>
                        <td className="title">
                          <Link href={courseHref(c.courseId)}>{c.courseTitle}</Link>
                        </td>
                        <td className="text">{c.via === 'test' ? `Test passed · ${c.score ?? 0}%` : 'Every module'}</td>
                        <td className="num">v{c.courseVersion}</td>
                        <td className="num">{dmy(c.completedAt)}</td>
                      </tr>
                    ))}
                    {record.completions.length === 0 ? (
                      <tr className="row">
                        <td colSpan={4} className="muted">
                          Nothing completed yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
        <aside className="ws-side">
          <div>
            <h2>In progress</h2>
            {record.inProgress.length ? (
              <ul className="lp-list">
                {record.inProgress.map((x) => (
                  <li key={x.course.id}>
                    <Link className="link-u" href={courseHref(x.course.id)}>
                      {x.course.title}
                    </Link>{' '}
                    <span className="muted">
                      · {x.modulesDone} of {x.modulesTotal} modules
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted" style={{ margin: 0, fontSize: 15 }}>
                Nothing started and unfinished.
              </p>
            )}
          </div>
        </aside>
      </div>
    </section>
  )
}
