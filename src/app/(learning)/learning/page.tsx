import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { Icon } from '@/components/k7/Icon'
import { AssignedLedger, CourseLedger, NotificationList } from '@/components/learning/Parts'
import { certificatesOf, MY_CERTIFICATES } from '@/lib/learning/certificates'
import { catalogueFor, COURSES, courseHref, homeCounts } from '@/lib/learning/learn'
import { LEARNING } from '@/lib/learning/model'
import { listNotifications } from '@/lib/learning/notify'
import { isDesk, requireLearner } from '@/lib/learning/session'
import { getLearningSettings } from '@/lib/learning/settings'

export const metadata: Metadata = { title: 'Home' }

const pad = (n: number) => String(n).padStart(2, '0')

/* The learner's home (section 09's help-centre shape, as the partner home): the question, the person's counts as the strip,
   what is assigned with its due date, the courses in progress, the ways in, the latest notices. */
export default async function LearningHome() {
  const me = await requireLearner(LEARNING)
  const [cat, certs, settings, notes] = await Promise.all([catalogueFor(me.person), certificatesOf(me.person.id), getLearningSettings(), listNotifications({ email: me.email, roles: me.roles }, 3)])
  const counts = homeCounts(cat, certs, settings.certificates.reminderDays)
  const first = (me.person.name || me.name).split(' ')[0]
  const open = cat.assigned.filter((a) => a.standing.state !== 'done')
  const going = cat.rows.filter((r) => !r.standing.complete && r.standing.state !== 'notStarted')
  return (
    <>
      <section className="sheet help-hero g-panel" aria-labelledby="home-h">
        <div className="hero-meta label">
          <span>
            K7 Learning{me.person.department ? ` · ${me.person.department}` : ''}
            {me.person.designation ? ` · ${me.person.designation}` : ''}
          </span>
          <span>Signed in as {me.email}</span>
        </div>
        <h1 id="home-h" className="h-page">
          {first ? `Hello ${first}. ` : ''}What are you learning today?
        </h1>
        <div className="mine-strip">
          <Link href={`${COURSES}?view=assigned`}>
            <span className="n">{pad(counts.overdue)}</span>
            <span className="label">Overdue</span>
          </Link>
          <Link href={`${COURSES}?view=assigned`}>
            <span className="n">{pad(counts.dueSoon + counts.due)}</span>
            <span className="label">Assigned, to do</span>
          </Link>
          <Link href={COURSES}>
            <span className="n">{pad(counts.inProgress)}</span>
            <span className="label">In progress</span>
          </Link>
          <Link href={MY_CERTIFICATES}>
            <span className="n">{pad(counts.certificates)}</span>
            <span className="label">Certificates</span>
          </Link>
        </div>
        {!me.person.department ? <p className="hint" style={{ marginTop: 18 }}>Your department is not on record yet, so only the courses for everyone show. L&D fills it from the HR export.</p> : null}
      </section>

      <section className="sheet ws g-paper" aria-labelledby="todo-h">
        <div className="phome">
          <div>
            <h2 id="todo-h">Assigned to you</h2>
            <AssignedLedger label={open.length ? 'To do' : 'Assigned'} rows={open.length ? open : cat.assigned} href={(a) => courseHref(a.assignment.courseId)} empty="Nothing is assigned to you. Courses for your department are under Courses." />
            {going.length ? (
              <div style={{ marginTop: 'clamp(28px, 3cqw, 40px)' }}>
                <h2>Carry on</h2>
                <CourseLedger label="In progress" rows={going} href={(r) => courseHref(r.course.id)} due />
              </div>
            ) : null}
          </div>
          <aside className="ws-side">
            <div>
              <h2>Latest</h2>
              {notes.length ? <NotificationList rows={notes} /> : <p className="muted" style={{ margin: 0, fontSize: 15 }}>Nothing yet. Assignments, due dates and certificates are told here and by email.</p>}
              <p className="more">
                <Link className="link-u" href={`${LEARNING}/notifications`}>
                  Every notification
                </Link>
              </p>
            </div>
          </aside>
        </div>
      </section>
      <section className="sheet g-paper" aria-labelledby="ways-h">
        <div className="sheet-head">
          <h2 id="ways-h" className="h-sheet">
            Ways in.
          </h2>
        </div>
        <div className="paths ilist">
          <div className="irow">
            <Icon name="mortarboard" />
            <span className="irow-title">
              <Link href={COURSES}>Courses</Link>
            </span>
            <span className="desc">
              {pad(counts.courses)} open to you, {pad(counts.complete)} complete: the tracks for {me.person.department || 'everyone'}, and what L&D assigns you.
            </span>
            <span className="arrow" aria-hidden="true">
              →
            </span>
          </div>
          <div className="irow">
            <Icon name="certificate" />
            <span className="irow-title">
              <Link href={MY_CERTIFICATES}>Certificates</Link>
            </span>
            <span className="desc">{pad(counts.certificates)} current. Each is a PDF with a number that K7 staff can verify.</span>
            <span className="arrow" aria-hidden="true">
              →
            </span>
          </div>
          {me.reports.length ? (
            <div className="irow">
              <Icon name="network" />
              <span className="irow-title">
                <Link href={`${LEARNING}/team`}>Your team</Link>
              </span>
              <span className="desc">{pad(me.reports.length)} people report to you: what is assigned to them, and who is overdue.</span>
              <span className="arrow" aria-hidden="true">
                →
              </span>
            </div>
          ) : null}
          {isDesk(me) ? (
            <div className="irow">
              <Icon name="ledger" />
              <span className="irow-title">
                <Link href={`${LEARNING}/desk`}>Learning desk</Link>
              </span>
              <span className="desc">Courses, assignments, people, certificates and reports, for L&D.</span>
              <span className="arrow" aria-hidden="true">
                →
              </span>
            </div>
          ) : null}
        </div>
      </section>
    </>
  )
}
