import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { DeskNav } from '@/components/learning/DeskNav'
import { Field, Flash, Options, PersonCell } from '@/components/learning/Parts'
import { DESK, PEOPLE_CSV_COLUMNS } from '@/lib/learning/model'
import { departmentsInUse, listPeople } from '@/lib/learning/people'
import { isAdmin, requireLearningRole } from '@/lib/learning/session'
import { getLearningSettings } from '@/lib/learning/settings'
import { dmy } from '@/lib/support/format'

import { addPersonAction, importPeopleAction } from '../actions'

export const metadata: Metadata = { title: 'People · desk' }

const PEOPLE = `${DESK}/people`

type SP = { q?: string; department?: string; status?: string; ok?: string; error?: string; lines?: string }

/* The directory (decision 2): everyone who has signed in or came with the HR export, filtered by name, department and status;
   the HR import and the one-by-one add on the side (Learning admin). */
export default async function DeskPeople({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const me = await requireLearningRole(['learningAdmin', 'learningReporter'], PEOPLE)
  const status = sp.status === 'left' ? 'left' : sp.status === 'all' ? 'all' : 'active'
  const [people, settings] = await Promise.all([listPeople({ q: sp.q, department: sp.department, status }), getLearningSettings()])
  const departments = await departmentsInUse(settings.departments)
  const managers = new Set(people.map((p) => p.managerEmail).filter(Boolean))
  return (
    <>
      <DeskNav active="people" roles={me.roles} />
      <section className="sheet ws g-paper">
        <div className="ws-head">
          <div className="ws-head-main">
            <span className="label muted">Learning desk · people</span>
            <h1 className="h-util">The directory.</h1>
            <p className="lede">One row per employee: made when they first sign in, filled from the HR export. The department decides which tracks they see and which assignments reach them; the manager’s address decides who sees them on the team page and is told when they are overdue.</p>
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
        <form className="filters-inline" action={PEOPLE} method="get">
          <Field label="Search" id="q">
            <input id="q" name="q" type="search" placeholder="Name, email, employee ID, designation" defaultValue={sp.q ?? ''} />
          </Field>
          <Field label="Department" id="department" select>
            <select id="department" name="department" defaultValue={sp.department ?? ''}>
              <Options empty="Every department" items={[{ value: '—', label: 'No department' }, ...departments.map((d) => ({ value: d, label: d }))]} />
            </select>
          </Field>
          <Field label="Status" id="status" select>
            <select id="status" name="status" defaultValue={status}>
              <Options items={[{ value: 'active', label: 'Active' }, { value: 'left', label: 'Left' }, { value: 'all', label: 'Everyone' }]} />
            </select>
          </Field>
          <button className="btn btn-line btn-sm" type="submit">
            Show
          </button>
        </form>
        <div className="phome">
          <div>
            <div className="filed ledger">
              <span className="ftab label">
                People <span className="muted">· {String(people.length).padStart(2, '0')}</span>
              </span>
              <div className="table-wrap">
                <table className="dtable lp-table">
                  <thead>
                    <tr>
                      <th scope="col">Person</th>
                      <th scope="col">Designation</th>
                      <th scope="col">Manager</th>
                      <th scope="col">Last sign-in</th>
                    </tr>
                  </thead>
                  <tbody>
                    {people.map((p) => (
                      <tr className={`row${p.status === 'left' ? ' is-off' : ''}`} key={p.id}>
                        <PersonCell p={p} href={`${PEOPLE}/${p.id}`} />
                        <td className="text">
                          {p.designation || <span className="muted">—</span>}
                          {managers.has(p.email) ? <div className="muted mono-note">manager</div> : null}
                        </td>
                        <td className="text">{p.managerEmail || <span className="muted">—</span>}</td>
                        <td className="num">{p.lastSignIn ? dmy(p.lastSignIn) : <span className="muted">never</span>}</td>
                      </tr>
                    ))}
                    {people.length === 0 ? (
                      <tr className="row">
                        <td colSpan={4} className="muted">
                          Nobody in this view.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          {isAdmin(me) ? (
            <aside className="ws-side">
              <div className="decide">
                <h2>Import from HR</h2>
                <p className="muted" style={{ margin: '0 0 14px', fontSize: 15 }}>
                  A CSV with a header row and at least an email column. New people are added; for people already here, only the columns a row fills change (a blank cell keeps the value). <a className="link-u" href={`${PEOPLE}/template.csv`}>The template</a>.
                </p>
                <form action={importPeopleAction} className="form-grid">
                  <Field id="csv" label="HR export (CSV)" required span>
                    <input id="csv" name="csv" type="file" accept=".csv,text/csv" required />
                  </Field>
                  <div className="form-actions span-2">
                    <button className="btn btn-primary" type="submit">
                      Import →
                    </button>
                  </div>
                </form>
                <p className="lp-hint">
                  Columns: <code>{PEOPLE_CSV_COLUMNS.join(', ')}</code>. Dates as 2024-06-03 or 03-06-2024; a status of “left” marks a leaver.
                </p>
              </div>
              <div>
                <h2>Add one person</h2>
                <form action={addPersonAction} className="form-grid">
                  <Field id="email" label="Work email" required span>
                    <input id="email" name="email" type="email" required />
                  </Field>
                  <Field id="name" label="Name" span>
                    <input id="name" name="name" type="text" />
                  </Field>
                  <Field id="dept" label="Department" select span>
                    <select id="dept" name="department" defaultValue="">
                      <Options empty="None yet" items={departments.map((d) => ({ value: d, label: d }))} />
                    </select>
                  </Field>
                  <Field id="managerEmail" label="Manager’s email" span>
                    <input id="managerEmail" name="managerEmail" type="email" />
                  </Field>
                  <div className="form-actions span-2">
                    <button className="btn btn-line" type="submit">
                      Add →
                    </button>
                  </div>
                </form>
              </div>
            </aside>
          ) : null}
        </div>
        <p className="more">
          <Link className="link-u" href={`${DESK}/reports`}>
            The reports
          </Link>
        </p>
      </section>
    </>
  )
}
