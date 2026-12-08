import Link from 'next/link'
import React from 'react'

import { CertStateTag, QrSvg } from '@/components/partner/Certificates'
import { Pid } from '@/components/partner/Parts'
import { ModulesBar, TestStateTag } from '@/components/partner/Training'
import type { PersonAssignment } from '@/lib/learning/assignments'
import type { CourseRow } from '@/lib/learning/learn'
import { ASSIGN_STATE_LABEL, dueWords, LEARN_STATE_LABEL, nextAction, standingWords, STAFF_ROLE_LABEL, type AssignState, type ComplianceRow, type LCertificate, type LCertState, type LearnState, type Person, type StaffRole } from '@/lib/learning/model'
import { dmy } from '@/lib/support/format'

export { Empty, Field, Flash, Options, Strip, NotificationList, Bell } from '@/components/partner/Parts'
export { CertStateTag, QrSvg }

/* Section 11 · Learning (design-system/components/LearningParts/README.md): the assignment state and the due date (L1), the person
   cell (L2), the compliance bar (L3), the counters and ledgers the desk reads. The course, module, test and certificate parts are
   section 10's (P29–P33), shared with the partner portal. Server components. */

const pad = (n: number) => String(n).padStart(2, '0')

/** L1 The assignment state: Done solid, Due quiet, Due soon state, Overdue on signal (the one that needs someone). */
export const AssignTag: React.FC<{ state: AssignState }> = ({ state }) => <span className={state === 'done' ? 'tag tag-solid' : state === 'overdue' ? 'tag tag-signal' : state === 'dueSoon' ? 'tag tag-state' : 'tag'}>{ASSIGN_STATE_LABEL[state]}</span>

/** L1 The due cell: the tag, then the words in mono (Due in 4 days · 12-12-2026). */
export const DueCell: React.FC<{ a: PersonAssignment['standing'] }> = ({ a }) => (
  <span className={`lp-due${a.state === 'overdue' ? ' is-overdue' : ''}`}>
    <AssignTag state={a.state} />
    <span className="when">
      {dueWords(a)}
      {a.state !== 'done' ? ` · ${dmy(a.dueAt)}` : ''}
    </span>
  </span>
)

/** The learner's state on a course, for the ledgers: Complete solid, Test ready and Recertify signal, Not passed state. */
export const LearnTag: React.FC<{ state: LearnState }> = ({ state }) => <span className={state === 'complete' ? 'tag tag-solid' : state === 'testReady' || state === 'recertify' ? 'tag tag-signal' : state === 'failed' ? 'tag tag-state' : state === 'notStarted' || state === 'locked' ? 'tag tag-dashed' : 'tag'}>{LEARN_STATE_LABEL[state]}</span>

export const LCertTag: React.FC<{ state: LCertState }> = ({ state }) => <CertStateTag state={state} />

/** L2 The person: the name, then the address and the department in muted. */
export const PersonCell: React.FC<{ p: Pick<Person, 'name' | 'email' | 'department'>; href?: string }> = ({ p, href }) => (
  <td className="person">
    {href ? <Link href={href}>{p.name || p.email}</Link> : p.name || p.email}
    <span className="muted">
      {p.email}
      {p.department ? ` · ${p.department}` : ''}
    </span>
  </td>
)

/** L3 The compliance bar: done in ink, overdue in signal, the rest on the line; the share in mono beside it. */
export const ComplianceBar: React.FC<{ row: Pick<ComplianceRow, 'reached' | 'done' | 'overdue' | 'rate'> }> = ({ row }) => (
  <span className="cbar" title={`${row.done} of ${row.reached} done · ${row.overdue} overdue`}>
    <span className="cbar-track" aria-hidden="true">
      <i className="is-done" style={{ width: `${row.reached ? (row.done / row.reached) * 100 : 0}%` }} />
      <i className="is-over" style={{ width: `${row.reached ? (row.overdue / row.reached) * 100 : 0}%` }} />
    </span>
    <span className="cbar-n">{row.rate === null ? '—' : `${row.rate}%`}</span>
  </span>
)

/** Section 09's counter: the number large, the label beneath; signal when someone must act on it. */
export const Counter: React.FC<{ label: string; n: number; href?: string; signal?: boolean }> = ({ label, n, href, signal }) => {
  const inner = (
    <>
      <span className="n">{pad(n)}</span>
      <span className="label">{label}</span>
    </>
  )
  const cls = `kpi${signal && n > 0 ? ' is-signal' : ''}`
  return href ? (
    <Link className={cls} href={href}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  )
}

export const StaffRoleTags: React.FC<{ roles: StaffRole[] }> = ({ roles }) => <span className="roles">{roles.length ? roles.map((r) => <span key={r} className="tag">{STAFF_ROLE_LABEL[r]}</span>) : <span className="tag tag-dashed">Learner</span>}</span>

/** The learner's course ledger: one filed ledger, each course with its modules bar, the state, the due date when assigned, the
    best score and one action. */
export const CourseLedger: React.FC<{ label: string; rows: CourseRow[]; href: (r: CourseRow) => string; due?: boolean }> = ({ label, rows, href, due }) => (
  <section className="filed ledger" aria-label={label}>
    <span className="ftab label">
      {label} <span className="muted">· {pad(rows.length)}</span>
    </span>
    <div className="table-wrap">
      <table className="dtable trn-table lp-table">
        <thead>
          <tr>
            <th scope="col">Course</th>
            <th scope="col">Modules</th>
            <th scope="col">State</th>
            {due ? <th scope="col">Due</th> : null}
            <th scope="col" className="num">
              Best
            </th>
            <th scope="col" className="num">
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr className="row" key={r.course.id}>
              <td className="title">
                <Link href={href(r)}>{r.course.title}</Link>
                {r.course.description ? <div className="muted lib-desc">{r.course.description}</div> : null}
                <div className="muted mono-note">
                  v{r.course.version}
                  {r.course.assessment === 'none' ? ' · no test' : ''}
                  {r.course.certifying ? ' · certificate' : ''}
                </div>
              </td>
              <td className="text">
                <ModulesBar modules={r.modules} progress={new Map(r.progress.map((p) => [p.moduleId, p]))} rules={r.rules} compact />
                <div className="muted">{standingWords(r.standing)}</div>
              </td>
              <td className="status">
                <LearnTag state={r.standing.state} />
              </td>
              {due ? <td className="text">{r.assignment ? <DueCell a={r.assignment.standing} /> : <span className="muted">—</span>}</td> : null}
              <td className="num">{r.standing.best ? `${r.standing.best.score ?? 0}%` : '—'}</td>
              <td className="num lib-act">
                <Link className="btn btn-line btn-sm" href={href(r)}>
                  {nextAction(r.standing)}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </section>
)

/** The person's assignments as a ledger: course, due, state, assigned by L&D's note. */
export const AssignedLedger: React.FC<{ label: string; rows: PersonAssignment[]; href?: (a: PersonAssignment) => string; empty?: string }> = ({ label, rows, href, empty = 'Nothing assigned.' }) => (
  <section className="filed ledger" aria-label={label}>
    <span className="ftab label">
      {label} <span className="muted">· {pad(rows.length)}</span>
    </span>
    <div className="table-wrap">
      <table className="dtable lp-table">
        <thead>
          <tr>
            <th scope="col">Course</th>
            <th scope="col">Due</th>
            <th scope="col">Assigned</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr className="row" key={r.assignment.id}>
              <td className="title">
                {href ? <Link href={href(r)}>{r.assignment.courseTitle}</Link> : r.assignment.courseTitle}
                {r.assignment.note ? <div className="muted lib-desc">{r.assignment.note}</div> : null}
              </td>
              <td className="text">
                <DueCell a={r.standing} />
              </td>
              <td className="num">{dmy(r.standing.reachedAt)}</td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr className="row">
              <td colSpan={3} className="muted">
                {empty}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  </section>
)

/** The certificate ledger (section 10 P35's shape, one kind). */
export const LCertLedger: React.FC<{ rows: { c: LCertificate; state: LCertState }[]; href: (c: LCertificate) => string; label: string; who?: boolean; empty?: string }> = ({ rows, href, label, who, empty = 'No certificate yet.' }) => (
  <div className="filed ledger cert-ledger">
    <span className="ftab label">
      {label} <span className="muted">· {pad(rows.length)}</span>
    </span>
    <div className="table-wrap">
      <table className="dtable cert-table lp-table">
        <thead>
          <tr>
            <th scope="col">Certificate</th>
            {who ? <th scope="col">Holder</th> : null}
            <th scope="col">Course</th>
            <th scope="col">State</th>
            <th scope="col">Issued</th>
            <th scope="col">Valid to</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ c, state }) => (
            <tr className={`row${state === 'expired' || state === 'revoked' || state === 'superseded' ? ' is-off' : ''}`} key={c.id}>
              <td className="title">
                <Pid id={c.number} href={href(c)} />
              </td>
              {who ? <PersonCell p={{ name: c.personName, email: c.personEmail, department: c.department }} /> : null}
              <td className="text">
                {c.courseTitle}
                <div className="muted mono-note">{c.score !== null ? `${c.score}% · ${c.band}` : 'Completed'} · v{c.courseVersion}</div>
              </td>
              <td className="status">
                <CertStateTag state={state} />
              </td>
              <td className="num">{c.issuedAt ? dmy(c.issuedAt) : '—'}</td>
              <td className="num">{c.expiresAt ? dmy(c.expiresAt) : 'No expiry'}</td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr className="row">
              <td colSpan={who ? 6 : 5} className="muted">
                {empty}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  </div>
)

/** The certificate's filed facts. */
export const LCertFacts: React.FC<{ c: LCertificate; state: LCertState; verifyUrl: string }> = ({ c, state, verifyUrl }) => (
  <dl className="meta-rows cert-facts">
    <dt>Status</dt>
    <dd className="sans">
      <CertStateTag state={state} />
    </dd>
    <dt>Holder</dt>
    <dd className="sans">
      {c.personName}
      {c.department ? <span className="muted"> · {c.department}</span> : null}
    </dd>
    <dt>Course</dt>
    <dd className="sans">
      {c.courseTitle}
      <span className="muted">
        {c.trackName ? ` · ${c.trackName}` : ''} · v{c.courseVersion}
      </span>
    </dd>
    <dt>{c.score !== null ? 'Score' : 'Assessment'}</dt>
    <dd>{c.score !== null ? `${c.score}% · ${c.band}` : <span className="sans">Modules completed</span>}</dd>
    <dt>Issued</dt>
    <dd>{c.issuedAt ? dmy(c.issuedAt) : '—'}</dd>
    <dt>Valid to</dt>
    <dd>{c.expiresAt ? dmy(c.expiresAt) : <span className="sans">No expiry</span>}</dd>
    {c.status === 'revoked' ? (
      <>
        <dt>Revoked</dt>
        <dd className="sans">
          {c.revokedAt ? dmy(c.revokedAt) : ''}
          {c.revokedReason ? ` · ${c.revokedReason}` : ''}
        </dd>
      </>
    ) : null}
    {c.supersededBy ? (
      <>
        <dt>Replaced by</dt>
        <dd>{c.supersededBy}</dd>
      </>
    ) : null}
    <dt>Verify at</dt>
    <dd>
      <a className="link-u" href={verifyUrl}>
        {verifyUrl.replace(/^https?:\/\//, '')}
      </a>
    </dd>
  </dl>
)

export { TestStateTag }
