import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { CourseLedger, Empty, Flash, Strip } from '@/components/learning/Parts'
import { catalogueFor, COURSES, courseHref } from '@/lib/learning/learn'
import { requireLearner } from '@/lib/learning/session'

export const metadata: Metadata = { title: 'Courses' }

type SP = { view?: string; ok?: string; error?: string }

/* The catalogue (decision 7): what is assigned to the person first, then one ledger per track open to their department, then
   any assigned course whose track is not theirs. Each course with its modules bar, the state, the due date when assigned and
   one action. */
export default async function CoursesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const me = await requireLearner(COURSES)
  const cat = await catalogueFor(me.person)
  const assignedRows = cat.rows.filter((r) => r.assignment).sort((a, b) => (a.assignment!.standing.dueAt < b.assignment!.standing.dueAt ? -1 : 1))
  const onlyAssigned = sp.view === 'assigned'
  const done = cat.rows.filter((r) => r.standing.complete).length
  return (
    <section className="sheet ws g-paper">
      <div className="ws-head">
        <div className="ws-head-main">
          <span className="label muted">K7 Learning · courses</span>
          <h1 className="h-util">{onlyAssigned ? 'Assigned to you.' : 'Your courses.'}</h1>
          <p className="lede">Courses open to {me.person.department ? `${me.person.department} and to everyone` : 'everyone'}, and the ones L&D has assigned to you. A video module counts once you have watched most of it; a reading module when you mark it read. A course with a test is complete when you pass it.</p>
        </div>
        <div className="ws-actions">
          {onlyAssigned ? (
            <Link className="link-u" href={COURSES}>
              Every course →
            </Link>
          ) : (
            <Link className="link-u" href={`${COURSES}?view=assigned`}>
              Only what is assigned →
            </Link>
          )}
        </div>
      </div>
      {sp.ok && <Flash>{sp.ok}</Flash>}
      {sp.error && <Flash kind="error">{sp.error}</Flash>}
      <Strip
        items={[
          { label: 'Department', value: me.person.department || 'Not on record' },
          { label: 'Courses', value: `${String(cat.rows.length).padStart(2, '0')} · ${String(done).padStart(2, '0')} complete` },
          { label: 'Assigned', value: `${String(cat.assigned.length).padStart(2, '0')} · ${String(cat.assigned.filter((a) => a.standing.state === 'overdue').length).padStart(2, '0')} overdue` },
        ]}
      />
      {cat.rows.length === 0 ? (
        <Empty label="Courses">No course is published for your department yet, and nothing is assigned to you. L&D publishes tracks here; you will be told when something is assigned.</Empty>
      ) : (
        <div className="library trn-list">
          {assignedRows.length ? <CourseLedger label="Assigned to you" rows={assignedRows} href={(r) => courseHref(r.course.id)} due /> : null}
          {!onlyAssigned
            ? cat.groups.map((g) => (
                <CourseLedger key={g.track.id} label={`${g.track.name}${g.track.departments.length ? '' : ' · everyone'}`} rows={g.rows} href={(r) => courseHref(r.course.id)} />
              ))
            : null}
          {!onlyAssigned && cat.extra.filter((r) => !r.assignment).length ? <CourseLedger label="Other courses" rows={cat.extra.filter((r) => !r.assignment)} href={(r) => courseHref(r.course.id)} /> : null}
        </div>
      )}
    </section>
  )
}
