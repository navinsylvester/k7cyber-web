import 'server-only'

import { listAssignments, rosterOf, tellAssigned } from './assignments'
import { sweepCertificates } from './certificates'
import { dueSoonCovered, LEARNING, noticeKey, personLabel } from './model'
import { lnotify, noticeSentAt } from './notify'
import { activePeople } from './people'
import { getLearningSettings } from './settings'

/* The daily sweep (L4): `POST /api/learning/sweep` with the cron secret, or *Run the sweep* on the desk. For every active
   assignment and every person it reaches: the assigned notice once (new joiners and people moved into a department get theirs
   here), due soon once per cycle (not when the assigned notice already came inside the window: `dueSoonCovered`), overdue once per cycle to the person and, when the setting says so, to their manager. Then the
   certificates: expiry and the reminders. Every notice is keyed, so a second run the same day sends nothing new. */

export type SweepResult = { assignments: number; people: number; assigned: number; dueSoon: number; overdue: number; managers: number; certificatesExpired: number; certificatesReminded: number; errors: string[] }

const dmy = (iso: string): string => iso.slice(0, 10).split('-').reverse().join('-')

export const runSweep = async (at = new Date()): Promise<SweepResult> => {
  const [settings, people, assignments] = await Promise.all([getLearningSettings(), activePeople(), listAssignments('active')])
  const out: SweepResult = { assignments: assignments.length, people: people.length, assigned: 0, dueSoon: 0, overdue: 0, managers: 0, certificatesExpired: 0, certificatesReminded: 0, errors: [] }
  const byEmail = new Map(people.map((p) => [p.email, p]))
  for (const a of assignments) {
    let roster
    try {
      roster = await rosterOf(a, people, settings, at)
    } catch (e) {
      out.errors.push(`assignment ${a.id}: ${(e as Error).message}`)
      continue
    }
    for (const { person: p, standing } of roster) {
      try {
        if (standing.state === 'done') continue
        if (await tellAssigned(a, p, standing)) out.assigned++
        const href = `${LEARNING}/courses/${a.courseId}`
        if (standing.state === 'dueSoon' && !dueSoonCovered(await noticeSentAt(noticeKey('assigned', a.id, p.id, standing.cycle)), standing, settings.dueSoonDays)) {
          const r = await lnotify({ event: 'assignment.dueSoon', key: noticeKey('dueSoon', a.id, p.id, standing.cycle), subject: `Due ${standing.daysLeft <= 0 ? 'today' : `in ${standing.daysLeft} day${standing.daysLeft === 1 ? '' : 's'}`}: ${a.courseTitle}`, body: `“${a.courseTitle}” is due on ${dmy(standing.dueAt)}.`, href, to: { kind: 'person', email: p.email, name: p.name }, linkLabel: 'Open the course' })
          if (!r.skipped) out.dueSoon++
        }
        if (standing.state === 'overdue') {
          const r = await lnotify({ event: 'assignment.overdue', key: noticeKey('overdue', a.id, p.id, standing.cycle), subject: `Overdue: ${a.courseTitle}`, body: `“${a.courseTitle}” was due on ${dmy(standing.dueAt)}. Please complete it as soon as you can.`, href, to: { kind: 'person', email: p.email, name: p.name }, linkLabel: 'Open the course' })
          if (!r.skipped) out.overdue++
          if (settings.notifyManagers && p.managerEmail) {
            const m = byEmail.get(p.managerEmail)
            const rm = await lnotify({ event: 'assignment.managerOverdue', key: noticeKey('managerOverdue', a.id, p.id, standing.cycle), subject: `${personLabel(p)} is overdue on ${a.courseTitle}`, body: `${personLabel(p)}${p.department ? ` (${p.department})` : ''} has not completed “${a.courseTitle}”, which was due on ${dmy(standing.dueAt)}.`, href: `${LEARNING}/team/${p.id}`, to: { kind: 'person', email: p.managerEmail, name: m?.name }, linkLabel: 'Open your team' })
            if (!rm.skipped) out.managers++
          }
        }
      } catch (e) {
        out.errors.push(`assignment ${a.id} · ${p.email}: ${(e as Error).message}`)
      }
    }
  }
  try {
    const c = await sweepCertificates(at)
    out.certificatesExpired = c.expired
    out.certificatesReminded = c.reminded
  } catch (e) {
    out.errors.push(`certificates: ${(e as Error).message}`)
  }
  return out
}
