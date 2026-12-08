import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { DeskNav } from '@/components/learning/DeskNav'
import { AssignedLedger, Field, Flash, LCertLedger, Options, Strip } from '@/components/learning/Parts'
import { DESK_ASSIGNMENTS, reachingAssignments } from '@/lib/learning/assignments'
import { auditRows } from '@/lib/learning/audit'
import { certificatesOf, DESK_CERTIFICATES } from '@/lib/learning/certificates'
import { personRecord } from '@/lib/learning/desk'
import { DESK, lCertState } from '@/lib/learning/model'
import { departmentsInUse, loadPerson, listPeople } from '@/lib/learning/people'
import { isAdmin, requireLearningRole } from '@/lib/learning/session'
import { getLearningSettings } from '@/lib/learning/settings'
import { dmy, dmyHm } from '@/lib/support/format'

import { updatePersonAction } from '../../actions'

export const metadata: Metadata = { title: 'Person · desk' }

/* One person on the desk: the facts (editable by a Learning admin), what reaches them and where they stand, what they completed,
   their certificates, their direct reports, and the trail about them. */
export default async function DeskPerson({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams])
  const me = await requireLearningRole(['learningAdmin', 'learningReporter'], `${DESK}/people/${id}`)
  const p = await loadPerson(id)
  if (!p) notFound()
  const [assigned, record, certs, settings, reports, trail] = await Promise.all([reachingAssignments(p), personRecord(p), certificatesOf(p.id), getLearningSettings(), listPeople({ manager: p.email, status: 'active' }), auditRows({ personEmail: { equals: p.email } }, 20)])
  const departments = await departmentsInUse(settings.departments)
  const admin = isAdmin(me)
  return (
    <>
      <DeskNav active="people" roles={me.roles} />
      <section className="sheet ws g-paper">
        <div className="ws-head">
          <div className="ws-head-main">
            <span className="label muted">
              <Link className="link-u" href={`${DESK}/people`}>
                People
              </Link>{' '}
              · {p.email}
            </span>
            <h1 className="h-util">{p.name || p.email}.</h1>
          </div>
        </div>
        {sp.ok && <Flash>{sp.ok}</Flash>}
        {sp.error && <Flash kind="error">{sp.error}</Flash>}
        <Strip
          items={[
            { label: 'Department', value: p.department || 'Not on record' },
            { label: 'Status', value: p.status === 'left' ? 'Left' : 'Active' },
            { label: 'Assigned', value: `${assigned.length} · ${assigned.filter((a) => a.standing.state === 'overdue').length} overdue` },
            { label: 'Completed', value: String(record.completions.length).padStart(2, '0') },
            { label: 'Last sign-in', value: p.lastSignIn ? dmyHm(p.lastSignIn) : 'Never' },
          ]}
        />
        <div className="phome">
          <div>
            <AssignedLedger label="Assigned" rows={assigned} href={(a) => `${DESK_ASSIGNMENTS}/${a.assignment.id}`} />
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
              <LCertLedger rows={certs.map((c) => ({ c, state: lCertState(c, settings.certificates.reminderDays) }))} href={(c) => `${DESK_CERTIFICATES}/${c.id}`} label="Certificates" />
            </div>
            {trail.length ? (
              <div style={{ marginTop: 'clamp(28px, 3cqw, 40px)' }}>
                <h2>The trail</h2>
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
                          {t.from ? ` · ${t.from}` : ''}
                          {t.to ? ` → ${t.to}` : ''}
                          {t.comment ? ` · ${t.comment}` : ''}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
          </div>
          <aside className="ws-side">
            <div className={admin ? 'decide' : undefined}>
              <h2>The facts</h2>
              {admin ? (
                <form action={updatePersonAction} className="form-grid">
                  <input type="hidden" name="id" value={p.id} />
                  <Field id="name" label="Name" span>
                    <input id="name" name="name" type="text" defaultValue={p.name} />
                  </Field>
                  <Field id="department" label="Department" select span>
                    <select id="department" name="department" defaultValue={p.department}>
                      <Options empty="None" items={departments.map((d) => ({ value: d, label: d }))} />
                    </select>
                  </Field>
                  <Field id="designation" label="Designation" span>
                    <input id="designation" name="designation" type="text" defaultValue={p.designation} />
                  </Field>
                  <Field id="managerEmail" label="Manager’s email" span>
                    <input id="managerEmail" name="managerEmail" type="email" defaultValue={p.managerEmail} />
                  </Field>
                  <Field id="employeeId" label="Employee ID">
                    <input id="employeeId" name="employeeId" type="text" defaultValue={p.employeeId} />
                  </Field>
                  <Field id="location" label="Location">
                    <input id="location" name="location" type="text" defaultValue={p.location} />
                  </Field>
                  <Field id="joinedOn" label="Joined on">
                    <input id="joinedOn" name="joinedOn" type="date" defaultValue={p.joinedOn ? p.joinedOn.slice(0, 10) : ''} />
                  </Field>
                  <Field id="status" label="Status" select>
                    <select id="status" name="status" defaultValue={p.status}>
                      <Options items={[{ value: 'active', label: 'Active' }, { value: 'left', label: 'Left' }]} />
                    </select>
                  </Field>
                  <div className="form-actions span-2">
                    <button className="btn btn-primary" type="submit">
                      Save →
                    </button>
                  </div>
                </form>
              ) : (
                <dl className="meta-rows">
                  <dt>Designation</dt>
                  <dd className="sans">{p.designation || '—'}</dd>
                  <dt>Manager</dt>
                  <dd className="sans">{p.managerEmail || '—'}</dd>
                  <dt>Employee ID</dt>
                  <dd>{p.employeeId || '—'}</dd>
                  <dt>Location</dt>
                  <dd className="sans">{p.location || '—'}</dd>
                  <dt>Joined</dt>
                  <dd>{p.joinedOn ? dmy(p.joinedOn) : '—'}</dd>
                </dl>
              )}
            </div>
            {reports.length ? (
              <div>
                <h2>Reports to them</h2>
                <ul className="lp-list">
                  {reports.map((r) => (
                    <li key={r.id}>
                      <Link className="link-u" href={`${DESK}/people/${r.id}`}>
                        {r.name || r.email}
                      </Link>
                      {r.department ? <span className="muted"> · {r.department}</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </aside>
        </div>
      </section>
    </>
  )
}
