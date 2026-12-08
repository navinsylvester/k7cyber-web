import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { DeskNav } from '@/components/learning/DeskNav'
import { Field, Flash, Options } from '@/components/learning/Parts'
import { assignableCourses, DESK_ASSIGNMENTS } from '@/lib/learning/assignments'
import { activePeople, departmentsInUse } from '@/lib/learning/people'
import { requireLearningRole } from '@/lib/learning/session'
import { getLearningSettings } from '@/lib/learning/settings'

import { createAssignmentAction } from '../../actions'

export const metadata: Metadata = { title: 'Assign a course · desk' }

/* The new assignment: the course, whom it reaches, when it is due, whether it repeats, which version counts, a note. The form
   posts once; the server checks it (assignmentProblem) and tells the people it reaches. */
export default async function NewAssignment({ searchParams }: { searchParams: Promise<{ courseId?: string; error?: string; emails?: string }> }) {
  const sp = await searchParams
  const me = await requireLearningRole(['learningAdmin'], `${DESK_ASSIGNMENTS}/new`)
  const [courses, settings, people] = await Promise.all([assignableCourses(), getLearningSettings(), activePeople()])
  const departments = await departmentsInUse(settings.departments)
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
              · new
            </span>
            <h1 className="h-util">Assign a course.</h1>
            <p className="lede">Only published courses can be assigned. Someone who has already completed the course counts as done (unless you ask for a newer version), and a repeating assignment comes due again that many months after each completion.</p>
          </div>
        </div>
        {sp.error && <Flash kind="error">{sp.error}</Flash>}
        <form className="form-grid lp-form" action={createAssignmentAction} style={{ maxWidth: 880 }}>
          <Field label="Course" id="courseId" required select span>
            <select id="courseId" name="courseId" required defaultValue={sp.courseId ?? ''}>
              <Options empty="Choose a published course…" items={courses.map((c) => ({ value: c.id, label: `${c.title} · v${c.version}${c.assessment === 'none' ? ' · no test' : ''}` }))} />
            </select>
          </Field>
          <fieldset className="span-2">
            <legend className="label">Who</legend>
            <div className="seg-choice" role="group" aria-label="Who">
              <label>
                <input type="radio" name="audience" value="everyone" defaultChecked /> Everyone
              </label>
              <label>
                <input type="radio" name="audience" value="departments" /> Departments
              </label>
              <label>
                <input type="radio" name="audience" value="people" /> Named people
              </label>
            </div>
            <p className="lp-hint">For those two choices, tick the departments or give the people below; the other is ignored.</p>
          </fieldset>
          <fieldset className="span-2">
            <legend className="label">Departments</legend>
            <div className="checks">
              {departments.map((d) => (
                <label className="check" key={d}>
                  <input type="checkbox" name="departments" value={d} /> {d}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Named people: work emails" id="peopleEmails" span hint={`One per line or separated by commas; each must be in the directory (${people.length} active people now).`}>
            <textarea id="peopleEmails" name="peopleEmails" rows={4} placeholder={'priya.raman@k7computing.com\narun.kumar@k7computing.com'} defaultValue={sp.emails ?? ''} />
          </Field>
          <fieldset className="span-2">
            <legend className="label">Due</legend>
            <div className="due-row">
              <div className="seg-choice" role="group" aria-label="Due">
                <label>
                  <input type="radio" name="dueMode" value="days" defaultChecked /> Within days
                </label>
                <label>
                  <input type="radio" name="dueMode" value="date" /> By a date
                </label>
              </div>
              <Field label="Days after it reaches the person" id="dueDays">
                <input id="dueDays" name="dueDays" type="number" min={1} max={365} defaultValue={30} />
              </Field>
              <Field label="Or the date" id="dueDate" hint={`People who arrive after it get ${settings.newJoinerDays} days.`}>
                <input id="dueDate" name="dueDate" type="date" />
              </Field>
            </div>
          </fieldset>
          <Field label="Repeat every (months)" id="recurMonths" hint="Blank: once. 12 for a yearly refresher.">
            <input id="recurMonths" name="recurMonths" type="number" min={1} max={60} />
          </Field>
          <Field label="Count completions from version" id="minVersion" hint="Blank: any version counts.">
            <input id="minVersion" name="minVersion" type="number" min={1} />
          </Field>
          <Field label="Note to the people" id="note" span hint="Why it matters, in a line; it goes with the notice.">
            <textarea id="note" name="note" rows={3} maxLength={1000} />
          </Field>
          <div className="form-actions span-2">
            <button className="btn btn-primary" type="submit">
              Assign and tell them →
            </button>
            <Link className="link-u" href={DESK_ASSIGNMENTS}>
              Cancel
            </Link>
          </div>
        </form>
      </section>
    </>
  )
}
