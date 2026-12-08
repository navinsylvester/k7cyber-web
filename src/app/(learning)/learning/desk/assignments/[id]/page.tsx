import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { DeskNav } from '@/components/learning/DeskNav'
import { ComplianceBar, Counter, DueCell, Flash, PersonCell, Strip } from '@/components/learning/Parts'
import { DESK_ASSIGNMENTS, loadAssignment, rosterOf } from '@/lib/learning/assignments'
import { DESK_COURSES } from '@/lib/learning/desk'
import { AUDIENCE_LABEL, complianceByDepartment, DESK, dueText } from '@/lib/learning/model'
import { requireLearningRole } from '@/lib/learning/session'
import { dmy } from '@/lib/support/format'

import { setAssignmentStatusAction } from '../../actions'

export const metadata: Metadata = { title: 'Assignment · desk' }

/* One assignment: whom it reaches and where each person stands (overdue first), the departments' compliance, close or reopen. */
export default async function AssignmentSheet({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams])
  const me = await requireLearningRole(['learningAdmin'], `${DESK_ASSIGNMENTS}/${id}`)
  const a = await loadAssignment(id)
  if (!a) notFound()
  const roster = await rosterOf(a)
  const c = complianceByDepartment(roster)
  const count = (s: string) => roster.filter((r) => r.standing.state === s).length
  return (
    <>
      <DeskNav active="assignments" roles={me.roles} />
      <section className="sheet ws g-paper">
        <div className="ws-head">
          <div className="ws-head-main">
            <span className="label muted">
              <Link className="link-u" href={DESK_ASSIGNMENTS}>
                Assignments
              </Link>{' '}
              · {a.status === 'closed' ? 'closed' : 'active'}
            </span>
            <h1 className="h-util">{a.courseTitle}.</h1>
            {a.note ? <p className="lede">{a.note}</p> : null}
          </div>
          <div className="ws-actions">
            <form action={setAssignmentStatusAction}>
              <input type="hidden" name="id" value={a.id} />
              <input type="hidden" name="status" value={a.status === 'closed' ? 'active' : 'closed'} />
              <button className={`btn ${a.status === 'closed' ? 'btn-primary' : 'btn-line'} btn-sm`} type="submit">
                {a.status === 'closed' ? 'Reopen' : 'Close the assignment'}
              </button>
            </form>
            <Link className="link-u" href={`${DESK_COURSES}/${a.courseId}`}>
              The course
            </Link>
          </div>
        </div>
        {sp.ok && <Flash>{sp.ok}</Flash>}
        {sp.error && <Flash kind="error">{sp.error}</Flash>}
        <Strip
          items={[
            { label: 'Reaches', value: a.audience === 'everyone' ? 'Everyone' : a.audience === 'departments' ? a.departments.join(', ') : `${a.people.length} named people` },
            { label: 'Who', value: AUDIENCE_LABEL[a.audience] },
            { label: 'Due', value: dueText(a) },
            { label: 'Counts', value: a.minVersion ? `version ${a.minVersion} on` : 'any version' },
            { label: 'Made', value: `${dmy(a.createdAt)}${a.createdBy ? ` · ${a.createdBy}` : ''}` },
          ]}
        />
        <div className="kpis" style={{ margin: 'clamp(24px, 3cqw, 32px) 0 clamp(32px, 4cqw, 48px)' }}>
          <Counter label="Overdue" n={count('overdue')} signal />
          <Counter label="Due soon" n={count('dueSoon')} />
          <Counter label="Due" n={count('due')} />
          <Counter label="Done" n={count('done')} />
        </div>
        <div className="phome">
          <div>
            <div className="filed ledger">
              <span className="ftab label">
                People <span className="muted">· {String(roster.length).padStart(2, '0')}</span>
              </span>
              <div className="table-wrap">
                <table className="dtable lp-table">
                  <thead>
                    <tr>
                      <th scope="col">Person</th>
                      <th scope="col">Manager</th>
                      <th scope="col">State</th>
                      <th scope="col">Reached</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roster.map((r) => (
                      <tr className="row" key={r.person.id}>
                        <PersonCell p={r.person} href={`${DESK}/people/${r.person.id}`} />
                        <td className="text">{r.person.managerEmail || <span className="muted">—</span>}</td>
                        <td className="text">
                          <DueCell a={r.standing} />
                        </td>
                        <td className="num">{dmy(r.standing.reachedAt)}</td>
                      </tr>
                    ))}
                    {roster.length === 0 ? (
                      <tr className="row">
                        <td colSpan={4} className="muted">
                          It reaches nobody in the directory yet.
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
              <h2>By department</h2>
              <div className="table-wrap">
                <table className="dtable lp-table">
                  <tbody>
                    {[...c.rows, c.total].map((r) => (
                      <tr key={r.department}>
                        <td className="title">{r.department}</td>
                        <td className="text">
                          <ComplianceBar row={r} />
                        </td>
                        <td className="num">
                          {r.done}/{r.reached}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </aside>
        </div>
      </section>
    </>
  )
}
