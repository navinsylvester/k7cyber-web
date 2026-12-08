import 'server-only'
import configPromise from '@payload-config'
import { getPayload, type Where } from 'payload'

import { listAssignments, rosterOf } from './assignments'
import { complianceByDepartment, dueText, toCompletion, toCsv, type Assignment, type AssignStanding, type ComplianceRow, type Person } from './model'
import { activePeople, listPeople } from './people'
import { getLearningSettings } from './settings'

/* Reports (L6): computed from the portal's rows, never stored. Compliance per active assignment by department; everyone overdue;
   the completions in a period. Each has a CSV with the same rows. */

const db = () => getPayload({ config: configPromise })
type Doc = Record<string, unknown>
const dmy = (iso: string | null): string => (iso ? iso.slice(0, 10).split('-').reverse().join('-') : '')

export type ComplianceReport = { assignment: Assignment; rows: ComplianceRow[]; total: ComplianceRow }
export type OverdueRow = { person: Person; assignment: Assignment; standing: AssignStanding; daysOverdue: number }

export const complianceReport = async (at = new Date()): Promise<{ reports: ComplianceReport[]; overdue: OverdueRow[] }> => {
  const [settings, people, assignments] = await Promise.all([getLearningSettings(), activePeople(), listAssignments('active')])
  const reports: ComplianceReport[] = []
  const overdue: OverdueRow[] = []
  for (const a of assignments) {
    const roster = await rosterOf(a, people, settings, at)
    const c = complianceByDepartment(roster)
    reports.push({ assignment: a, rows: c.rows, total: c.total })
    for (const r of roster) if (r.standing.state === 'overdue') overdue.push({ person: r.person, assignment: a, standing: r.standing, daysOverdue: Math.max(1, Math.floor((at.getTime() - new Date(r.standing.dueAt).getTime()) / 86400000)) })
  }
  overdue.sort((x, y) => y.daysOverdue - x.daysOverdue)
  return { reports, overdue }
}

export const complianceCsv = async (): Promise<string> => {
  const { reports } = await complianceReport()
  const rows: unknown[][] = [['Course', 'Due', 'Department', 'Reached', 'Done', 'Due soon', 'Overdue', 'Done %']]
  for (const r of reports) for (const x of [...r.rows, r.total]) rows.push([r.assignment.courseTitle, dueText(r.assignment), x.department, x.reached, x.done, x.dueSoon, x.overdue, x.rate ?? ''])
  return toCsv(rows)
}

export const overdueCsv = async (): Promise<string> => {
  const { overdue } = await complianceReport()
  const rows: unknown[][] = [['Name', 'Email', 'Employee ID', 'Department', 'Manager', 'Course', 'Due on', 'Days overdue']]
  for (const o of overdue) rows.push([o.person.name, o.person.email, o.person.employeeId, o.person.department, o.person.managerEmail, o.assignment.courseTitle, dmy(o.standing.dueAt), o.daysOverdue])
  return toCsv(rows)
}

export type CompletionRow = { at: string; person: Person | null; courseTitle: string; version: number; via: string; score: number | null }

export const completionsIn = async (fromIso: string | null, toIso: string | null): Promise<CompletionRow[]> => {
  const payload = await db()
  const and: Where[] = []
  if (fromIso) and.push({ completedAt: { greater_than_equal: fromIso } })
  if (toIso) and.push({ completedAt: { less_than_equal: toIso } })
  const [r, people] = await Promise.all([payload.find({ collection: 'learning-completions', where: and.length ? { and } : {}, limit: 50000, depth: 1, sort: '-completedAt', overrideAccess: true }), listPeople({ status: 'all' })])
  const byId = new Map(people.map((p) => [p.id, p]))
  return (r.docs as unknown as Doc[]).map((d) => {
    const c = toCompletion(d)
    return { at: c.completedAt, person: byId.get(c.personId) ?? null, courseTitle: String((d.course as Doc | null)?.title ?? ''), version: c.courseVersion, via: c.via === 'test' ? 'Test passed' : 'Modules done', score: c.score }
  })
}

export const completionsCsv = async (fromIso: string | null, toIso: string | null): Promise<string> => {
  const rows: unknown[][] = [['Completed on', 'Name', 'Email', 'Employee ID', 'Department', 'Course', 'Version', 'How', 'Score']]
  for (const c of await completionsIn(fromIso, toIso)) rows.push([dmy(c.at), c.person?.name ?? '', c.person?.email ?? '', c.person?.employeeId ?? '', c.person?.department ?? '', c.courseTitle, c.version, c.via, c.score ?? ''])
  return toCsv(rows)
}

/** The period from the page's `from` and `to` (YYYY-MM-DD), the end inclusive. */
export const periodFrom = (from?: string, to?: string): { fromIso: string | null; toIso: string | null } => ({
  fromIso: from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? `${from}T00:00:00.000Z` : null,
  toIso: to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? `${to}T23:59:59.999Z` : null,
})
