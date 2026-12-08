import type { Metadata } from 'next'
import React from 'react'

import { DeskNav } from '@/components/learning/DeskNav'
import { Field, Flash } from '@/components/learning/Parts'
import { DESK, STAFF_ROLE_LABEL, STAFF_ROLES } from '@/lib/learning/model'
import { requireLearningRole } from '@/lib/learning/session'
import { getLearningSettings } from '@/lib/learning/settings'

import { saveSettingsAction } from '../actions'

export const metadata: Metadata = { title: 'Settings · desk' }

/* The learning settings (global `learning-settings`): L&D staff and their roles, the departments, the assignment clocks, the test
   defaults, the certificates, the mail switch. One form, one save. */
export default async function DeskSettings({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams
  const me = await requireLearningRole(['learningAdmin'], `${DESK}/settings`)
  const s = await getLearningSettings()
  return (
    <>
      <DeskNav active="settings" roles={me.roles} />
      <section className="sheet ws g-paper">
        <div className="ws-head">
          <div className="ws-head-main">
            <span className="label muted">Learning desk · settings</span>
            <h1 className="h-util">Settings.</h1>
            <p className="lede">Who runs the desk, the departments the forms offer, how the due clocks and the tests behave by default, and the certificates.</p>
          </div>
        </div>
        {sp.ok && <Flash>{sp.ok}</Flash>}
        {sp.error && <Flash kind="error">{sp.error}</Flash>}
        <form action={saveSettingsAction} className="form-grid lp-form" style={{ maxWidth: 960 }}>
          <fieldset className="span-2">
            <legend className="label">L&D staff</legend>
            <div className="table-wrap">
              <table className="dtable staff-table">
                <thead>
                  <tr>
                    <th scope="col">Work email</th>
                    <th scope="col">Name</th>
                    {STAFF_ROLES.map((r) => (
                      <th scope="col" key={r}>
                        {STAFF_ROLE_LABEL[r]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {s.staff.map((m, i) => (
                    <tr key={m.email}>
                      <td>
                        <input name="staffEmail" type="email" defaultValue={m.email} aria-label="Work email" />
                      </td>
                      <td>
                        <input name="staffName" type="text" defaultValue={m.name} aria-label="Name" />
                      </td>
                      {STAFF_ROLES.map((r) => (
                        <td key={r}>
                          <input type="checkbox" name={`staffRole_${i}_${r}`} defaultChecked={m.roles.includes(r)} aria-label={STAFF_ROLE_LABEL[r]} />
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr>
                    <td>
                      <input name="newEmail" type="email" placeholder="Add: name@k7computing.com" aria-label="New work email" />
                    </td>
                    <td>
                      <input name="newName" type="text" placeholder="Name" aria-label="New name" />
                    </td>
                    {STAFF_ROLES.map((r) => (
                      <td key={r}>
                        <input type="checkbox" name={`newRole_${r}`} defaultChecked={r === 'learningAdmin'} aria-label={STAFF_ROLE_LABEL[r]} />
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="lp-hint">Clear an email to remove the person. The list must keep at least one Learning admin once it has one.</p>
            <label className="check" style={{ marginTop: 12 }}>
              <input type="checkbox" name="devStaffPass" defaultChecked={s.devStaffPass} /> Development sign-ins hold every L&D role (never in production)
            </label>
          </fieldset>
          <Field label="Departments (one per line)" id="departments" span hint="What the forms offer; the HR import adds any it brings.">
            <textarea id="departments" name="departments" rows={8} defaultValue={s.departments.join('\n')} />
          </Field>
          <Field label="Due soon (days before)" id="dueSoonDays">
            <input id="dueSoonDays" name="dueSoonDays" type="number" min={1} max={60} defaultValue={s.dueSoonDays} />
          </Field>
          <Field label="New joiners get (days)" id="newJoinerDays" hint="For a dated assignment that reaches them after its date.">
            <input id="newJoinerDays" name="newJoinerDays" type="number" min={1} max={180} defaultValue={s.newJoinerDays} />
          </Field>
          <label className="check">
            <input type="checkbox" name="notifyManagers" defaultChecked={s.notifyManagers} /> Tell managers when a report goes overdue
          </label>
          <label className="check">
            <input type="checkbox" name="emailEnabled" defaultChecked={s.emailEnabled} /> Send notices by email (the bell always has them)
          </label>
          <fieldset className="span-2">
            <legend className="label">Test defaults (a course may override them)</legend>
            <div className="due-row">
              <Field label="Watched share (%)" id="watchShare">
                <input id="watchShare" name="watchShare" type="number" min={10} max={100} defaultValue={Math.round(s.training.watchShare * 100)} />
              </Field>
              <Field label="Pass mark (%)" id="passMark">
                <input id="passMark" name="passMark" type="number" min={1} max={100} defaultValue={s.training.passMark} />
              </Field>
              <Field label="Time limit (minutes)" id="timeLimitMinutes">
                <input id="timeLimitMinutes" name="timeLimitMinutes" type="number" min={1} defaultValue={s.training.timeLimitMinutes} />
              </Field>
              <Field label="Questions per test" id="questionsPerTest">
                <input id="questionsPerTest" name="questionsPerTest" type="number" min={1} defaultValue={s.training.questionsPerTest} />
              </Field>
            </div>
            <label className="check" style={{ marginTop: 12 }}>
              <input type="checkbox" name="showAnswers" defaultChecked={s.training.showAnswers} /> Show the correct answers after a test
            </label>
          </fieldset>
          <fieldset className="span-2">
            <legend className="label">Certificates</legend>
            <div className="due-row">
              <Field label="Valid for (months)" id="validityMonths" hint="A course may set its own, or 0 for no expiry.">
                <input id="validityMonths" name="validityMonths" type="number" min={1} max={120} defaultValue={s.certificates.validityMonths} />
              </Field>
              <Field label="Reminders (days before)" id="reminderDays" hint="e.g. 60, 30">
                <input id="reminderDays" name="reminderDays" type="text" defaultValue={s.certificates.reminderDays.join(', ')} />
              </Field>
              <Field label="Merit from (%)" id="meritFrom">
                <input id="meritFrom" name="meritFrom" type="number" min={1} max={100} defaultValue={s.certificates.meritFrom} />
              </Field>
              <Field label="Distinction from (%)" id="distinctionFrom">
                <input id="distinctionFrom" name="distinctionFrom" type="number" min={1} max={100} defaultValue={s.certificates.distinctionFrom} />
              </Field>
            </div>
            <Field label="Issuer printed on the certificate" id="issuer" span>
              <input id="issuer" name="issuer" type="text" defaultValue={s.certificates.issuer} />
            </Field>
          </fieldset>
          <div className="form-actions span-2">
            <button className="btn btn-primary" type="submit">
              Save the settings →
            </button>
          </div>
        </form>
      </section>
    </>
  )
}
