import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { DeskNav } from '@/components/learning/DeskNav'
import { ComplianceBar, Field, PersonCell } from '@/components/learning/Parts'
import { DESK_ASSIGNMENTS } from '@/lib/learning/assignments'
import { DESK, dueText } from '@/lib/learning/model'
import { complianceReport, completionsIn, periodFrom } from '@/lib/learning/reports'
import { requireLearningRole } from '@/lib/learning/session'
import { dmy } from '@/lib/support/format'

export const metadata: Metadata = { title: 'Reports · desk' }

const REPORTS = `${DESK}/reports`

/* Reports (L6), from the portal's rows: compliance per active assignment by department, everyone overdue, completions in a
   period. Each with its CSV on its tab (section 10 P27's shape). */
export default async function DeskReports({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const sp = await searchParams
  const me = await requireLearningRole(['learningAdmin', 'learningReporter'], REPORTS)
  const { fromIso, toIso } = periodFrom(sp.from, sp.to)
  const [{ reports, overdue }, completions] = await Promise.all([complianceReport(), completionsIn(fromIso, toIso)])
  const q = new URLSearchParams({ ...(sp.from ? { from: sp.from } : {}), ...(sp.to ? { to: sp.to } : {}) }).toString()
  return (
    <>
      <DeskNav active="reports" roles={me.roles} />
      <section className="sheet ws g-paper">
        <div className="ws-head">
          <div className="ws-head-main">
            <span className="label muted">Learning desk · reports</span>
            <h1 className="h-util">Reports.</h1>
            <p className="lede">Computed from the portal’s records as they stand now. Compliance counts the active people each assignment reaches; done means a completion that counts for it.</p>
          </div>
        </div>
        <div className="rep-stack">
          <div className="filed ledger">
            <span className="ftab label rep-tab">
              Compliance by assignment <span className="muted">· {String(reports.length).padStart(2, '0')}</span>
              <a className="btn btn-line btn-sm" href={`${REPORTS}/compliance`}>
                CSV
              </a>
            </span>
            <div className="table-wrap">
              <table className="dtable lp-table rep-table">
                <thead>
                  <tr>
                    <th scope="col">Course · department</th>
                    <th scope="col">Done</th>
                    <th scope="col" className="num">
                      Reached
                    </th>
                    <th scope="col" className="num">
                      Due soon
                    </th>
                    <th scope="col" className="num">
                      Overdue
                    </th>
                  </tr>
                </thead>
                {reports.map((r) => (
                  <tbody key={r.assignment.id}>
                    <tr className="row">
                      <th scope="rowgroup" colSpan={5} className="title" style={{ textAlign: 'left', paddingTop: 18 }}>
                        <Link href={`${DESK_ASSIGNMENTS}/${r.assignment.id}`}>{r.assignment.courseTitle}</Link> <span className="muted mono-note">· {dueText(r.assignment)}</span>
                      </th>
                    </tr>
                    {r.rows.map((x) => (
                      <tr className="row" key={x.department}>
                        <td className="text">{x.department}</td>
                        <td className="text">
                          <ComplianceBar row={x} />
                        </td>
                        <td className="num">{x.reached}</td>
                        <td className="num">{x.dueSoon || '—'}</td>
                        <td className="num">{x.overdue ? <strong style={{ color: 'var(--acc)' }}>{x.overdue}</strong> : '—'}</td>
                      </tr>
                    ))}
                    <tr className="row sum">
                      <td className="text">
                        <strong>All</strong>
                      </td>
                      <td className="text">
                        <ComplianceBar row={r.total} />
                      </td>
                      <td className="num">{r.total.reached}</td>
                      <td className="num">{r.total.dueSoon || '—'}</td>
                      <td className="num">{r.total.overdue || '—'}</td>
                    </tr>
                  </tbody>
                ))}
                {reports.length === 0 ? (
                  <tbody>
                    <tr className="row">
                      <td colSpan={5} className="muted">
                        No active assignment.
                      </td>
                    </tr>
                  </tbody>
                ) : null}
              </table>
            </div>
          </div>

          <div className="filed ledger">
            <span className="ftab label rep-tab">
              Overdue <span className="muted">· {String(overdue.length).padStart(2, '0')}</span>
              <a className="btn btn-line btn-sm" href={`${REPORTS}/overdue`}>
                CSV
              </a>
            </span>
            <div className="table-wrap">
              <table className="dtable lp-table">
                <thead>
                  <tr>
                    <th scope="col">Person</th>
                    <th scope="col">Course</th>
                    <th scope="col">Manager</th>
                    <th scope="col">Due on</th>
                    <th scope="col" className="num">
                      Days over
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {overdue.map((o) => (
                    <tr className="row" key={`${o.assignment.id}:${o.person.id}`}>
                      <PersonCell p={o.person} href={`${DESK}/people/${o.person.id}`} />
                      <td className="text">{o.assignment.courseTitle}</td>
                      <td className="text">{o.person.managerEmail || <span className="muted">—</span>}</td>
                      <td className="num">{dmy(o.standing.dueAt)}</td>
                      <td className="num">{o.daysOverdue}</td>
                    </tr>
                  ))}
                  {overdue.length === 0 ? (
                    <tr className="row">
                      <td colSpan={5} className="muted">
                        Nobody is overdue.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <form className="filters-inline" action={REPORTS} method="get">
              <Field label="Completions from" id="from">
                <input id="from" name="from" type="date" defaultValue={sp.from ?? ''} />
              </Field>
              <Field label="To" id="to">
                <input id="to" name="to" type="date" defaultValue={sp.to ?? ''} />
              </Field>
              <button className="btn btn-line btn-sm" type="submit">
                Show
              </button>
            </form>
            <div className="filed ledger">
              <span className="ftab label rep-tab">
                Completions <span className="muted">· {String(completions.length).padStart(2, '0')}</span>
                <a className="btn btn-line btn-sm" href={`${REPORTS}/completions${q ? `?${q}` : ''}`}>
                  CSV
                </a>
              </span>
              <div className="table-wrap">
                <table className="dtable lp-table">
                  <thead>
                    <tr>
                      <th scope="col">Completed</th>
                      <th scope="col">Person</th>
                      <th scope="col">Course</th>
                      <th scope="col">How</th>
                    </tr>
                  </thead>
                  <tbody>
                    {completions.slice(0, 200).map((c, i) => (
                      <tr className="row" key={i}>
                        <td className="num">{dmy(c.at)}</td>
                        {c.person ? <PersonCell p={c.person} href={`${DESK}/people/${c.person.id}`} /> : <td className="muted">—</td>}
                        <td className="text">
                          {c.courseTitle} <span className="muted">· v{c.version}</span>
                        </td>
                        <td className="text">{c.via}{c.score !== null ? ` · ${c.score}%` : ''}</td>
                      </tr>
                    ))}
                    {completions.length === 0 ? (
                      <tr className="row">
                        <td colSpan={4} className="muted">
                          No completion in the period.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
              {completions.length > 200 ? <p className="more muted">The first 200 of {completions.length}; the CSV has them all.</p> : null}
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
