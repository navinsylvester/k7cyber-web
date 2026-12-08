import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { AssignedLedger, LCertLedger, Strip } from '@/components/learning/Parts'
import { reachingAssignments } from '@/lib/learning/assignments'
import { certificatesOf, VERIFY } from '@/lib/learning/certificates'
import { personRecord } from '@/lib/learning/desk'
import { lCertState, LEARNING } from '@/lib/learning/model'
import { requireManager } from '@/lib/learning/session'
import { getLearningSettings } from '@/lib/learning/settings'
import { dmy } from '@/lib/support/format'

export const metadata: Metadata = { title: 'Team member' }

/* One direct report's learning, for their manager: what is assigned and where it stands, what they have completed, their
   certificates (each number opens the verification page, which any employee may read; the certificate sheet itself is the
   holder's and L&D's), what they have started, the facts from HR. Only the manager's own reports; anyone else is a 404. */
export default async function TeamMemberPage({ params }: { params: Promise<{ personId: string }> }) {
  const { personId } = await params
  const me = await requireManager(`${LEARNING}/team/${personId}`)
  const person = me.reports.find((p) => p.id === personId)
  if (!person) notFound()
  const [assigned, record, certs, settings] = await Promise.all([reachingAssignments(person), personRecord(person), certificatesOf(person.id), getLearningSettings()])
  return (
    <section className="sheet ws g-paper">
      <div className="ws-head">
        <div className="ws-head-main">
          <span className="label muted">
            <Link className="link-u" href={`${LEARNING}/team`}>
              Your team
            </Link>{' '}
            · {person.email}
          </span>
          <h1 className="h-util">{person.name || person.email}.</h1>
        </div>
      </div>
      <Strip
        items={[
          { label: 'Department', value: person.department || '—' },
          { label: 'Designation', value: person.designation || '—' },
          { label: 'Assigned', value: `${assigned.length} · ${assigned.filter((a) => a.standing.state === 'overdue').length} overdue` },
          { label: 'Completed', value: String(record.completions.length).padStart(2, '0') },
        ]}
      />
      <div className="phome">
        <div>
          <AssignedLedger label="Assigned" rows={assigned} empty="Nothing is assigned to them." />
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
                        <td className="title">{c.courseTitle}</td>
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
          <div style={{ marginTop: 'clamp(28px, 3cqw, 40px)' }}>
            <LCertLedger rows={certs.map((c) => ({ c, state: lCertState(c, settings.certificates.reminderDays) }))} href={(c) => `${VERIFY}/${c.number}`} label="Certificates" />
          </div>
        </div>
        <aside className="ws-side">
          <div>
            <h2>In progress</h2>
            {record.inProgress.length ? (
              <ul className="lp-list">
                {record.inProgress.map((x) => (
                  <li key={x.course.id}>
                    {x.course.title}{' '}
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
          <div>
            <h2>The facts</h2>
            <dl className="meta-rows">
              <dt>Employee ID</dt>
              <dd>{person.employeeId || '—'}</dd>
              <dt>Location</dt>
              <dd className="sans">{person.location || '—'}</dd>
              <dt>Joined</dt>
              <dd>{person.joinedOn ? dmy(person.joinedOn) : '—'}</dd>
              <dt>Last sign-in</dt>
              <dd>{person.lastSignIn ? dmy(person.lastSignIn) : 'Never'}</dd>
            </dl>
          </div>
        </aside>
      </div>
    </section>
  )
}
