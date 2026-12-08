import { describe, expect, it } from 'vitest'

import {
  addDays,
  assignmentProblem,
  assignmentReaches,
  assignStanding,
  complianceByDepartment,
  csvCell,
  DEFAULT_LEARNING_SETTINGS,
  dueSoonCovered,
  filledColumns,
  importChanges,
  lCertificateNumber,
  learnStanding,
  nameFromEmail,
  noticeKey,
  normaliseLearningSettings,
  parseHrDate,
  parseLCertNumber,
  parsePeopleCsv,
  reportsOf,
  shouldIssue,
  staffRolesFor,
  toCsv,
  trackOpenTo,
  validityFor,
  type Assignment,
  type Completion,
  type LCourse,
  type LModule,
  type LProgress,
  type Person,
} from '@/lib/learning/model'
import { courseRules, type Attempt } from '@/lib/partner/training-model'

/* The employee learning portal without a tenant (docs/learning-portal/01-build-plan.md): the settings and the L&D roles, the HR
   import, who sees a track, whom an assignment reaches and when it is due (one-off, dated, new joiner, version, recurring), the
   standing on a course without a test, compliance, certificate numbers and validity, the CSV guard. */

const NOW = new Date('2026-12-07T10:00:00.000Z')
const S = DEFAULT_LEARNING_SETTINGS
const person = (over: Partial<Person> = {}): Person => ({ id: '1', email: 'priya@k7computing.com', name: 'Priya', employeeId: '', department: 'Customer Support', designation: '', location: '', managerEmail: 'arun@k7computing.com', status: 'active', joinedOn: null, source: 'import', lastSignIn: null, createdAt: '2025-01-01T00:00:00.000Z', ...over })
const assignment = (over: Partial<Assignment> = {}): Assignment => ({ id: '9', courseId: '5', courseTitle: 'Security awareness', audience: 'everyone', departments: [], people: [], dueMode: 'days', dueDate: null, dueDays: 30, recurMonths: null, minVersion: null, note: '', status: 'active', createdAt: '2026-12-01T09:00:00.000Z', createdBy: 'ld@k7computing.com', closedAt: null, ...over })
const done = (at: string, over: Partial<Completion> = {}): Completion => ({ id: 'c', personId: '1', courseId: '5', courseVersion: 1, completedAt: at, via: 'test', attemptId: '', score: 80, ...over })
const course = (over: Partial<LCourse> = {}): LCourse => ({ id: '5', trackId: '1', trackName: 'Onboarding', title: 'Policies', description: '', order: 1, status: 'published', version: 1, passMark: null, timeLimitMinutes: null, questionsPerTest: null, showAnswers: 'default', requiredShare: null, publishedAt: null, updatedAt: '', assessment: 'none', certifying: false, validityMonths: null, copiedFrom: '', ...over })
const mod = (id: string, over: Partial<LModule> = {}): LModule => ({ id, courseId: '5', title: `M${id}`, order: Number(id), description: '', reading: 'Read this.', video: null, outsideVideo: '', durationSeconds: null, requiredShare: null, attachments: [], status: 'published', link: '', ...over })
const prog = (moduleId: string, over: Partial<LProgress> = {}): LProgress => ({ id: moduleId, userId: '1', orgId: '', moduleId, courseId: '5', courseVersion: 1, ranges: [], duration: 0, watched: 0, share: 1, lastPosition: 0, completedAt: '2026-12-02T00:00:00.000Z', updatedAt: '2026-12-02T00:00:00.000Z', via: 'read', ...over })

describe('settings and roles', () => {
  it('reads the staff list, drops bad and duplicate addresses, keeps the defaults for what is missing', () => {
    const s = normaliseLearningSettings({ staff: [{ email: ' LD@K7Computing.com ', roles: ['learningAdmin', 'nope'] }, { email: 'ld@k7computing.com', roles: ['learningReporter'] }, { email: 'not-an-email' }], departments: [{ name: 'Sales' }, { name: ' sales ' }, { name: 'Engineering' }] })
    expect(s.staff).toEqual([{ email: 'ld@k7computing.com', name: '', roles: ['learningAdmin'] }])
    expect(s.departments).toEqual(['Sales', 'Engineering'])
    expect(s.dueSoonDays).toBe(7)
    expect(s.certificates.validityMonths).toBe(24)
    expect(normaliseLearningSettings({}).departments.length).toBeGreaterThan(3)
  })
  it('gives development sessions every role only while the pass is on and never in production', () => {
    const s = normaliseLearningSettings({ staff: [{ email: 'rep@k7computing.com', roles: ['learningReporter'] }] })
    expect(staffRolesFor('rep@k7computing.com', s, { dev: true, production: false })).toEqual(['learningReporter'])
    expect(staffRolesFor('x@k7computing.com', s, { dev: true, production: false })).toEqual(['learningAdmin', 'learningReporter'])
    expect(staffRolesFor('x@k7computing.com', s, { dev: true, production: true })).toEqual([])
    expect(staffRolesFor('x@k7computing.com', { ...s, devStaffPass: false }, { dev: true, production: false })).toEqual([])
    expect(staffRolesFor('x@k7computing.com', s, { dev: false, production: false })).toEqual([])
  })
})

describe('the HR import', () => {
  it('reads aliased headers, day-first dates, leavers, and refuses bad rows by line', () => {
    const csv = ['Work Email,Full Name,Emp ID,Dept,Job Title,Reports To,Date of Joining,Status', 'Priya@K7computing.com,Priya Raman,K7-1,Customer  Support,Engineer,arun@k7computing.com,03-06-2024,Active', 'bad,Nobody,,,,,,', 'priya@k7computing.com,Again,,,,,,', 'self@k7computing.com,Self,,,,self@k7computing.com,,', 'when@k7computing.com,When,,,,,31-02-2024,', 'gone@k7computing.com,Gone,,Sales,,,,Resigned', 'blank@k7computing.com,Blank,,,,,,'].join('\n')
    const r = parsePeopleCsv(csv)
    expect(r.rows.map((x) => x.email)).toEqual(['priya@k7computing.com', 'gone@k7computing.com', 'blank@k7computing.com'])
    expect(r.rows[0]).toMatchObject({ name: 'Priya Raman', employeeId: 'K7-1', department: 'Customer Support', designation: 'Engineer', managerEmail: 'arun@k7computing.com', joinedOn: '2024-06-03T00:00:00.000Z', status: 'active' })
    expect(r.rows[1]!.status).toBe('left')
    expect(r.rows[2]!.status).toBeNull()
    expect(r.errors.map((e) => e.line)).toEqual([3, 4, 5, 6])
    expect(parsePeopleCsv('name\nPriya').errors[0]!.message).toMatch(/no email column/)
  })
  it('updates only the columns a row fills; a blank status keeps a leaver a leaver', () => {
    const p = person({ designation: 'Engineer', status: 'left', department: 'customer support' })
    const row = parsePeopleCsv('email,designation,department,status\npriya@k7computing.com,Senior Engineer,Customer Support,').rows[0]!
    expect(importChanges(p, row, filledColumns(row))).toEqual({ designation: 'Senior Engineer' })
  })
  it('reads HR dates both ways and refuses impossible ones', () => {
    expect(parseHrDate('2024-06-03')).toBe('2024-06-03T00:00:00.000Z')
    expect(parseHrDate('3/6/2024')).toBe('2024-06-03T00:00:00.000Z')
    expect(parseHrDate('')).toBeNull()
    expect(parseHrDate('2024-02-30')).toBe('bad')
    expect(nameFromEmail('priya.raman@k7computing.com')).toBe('Priya Raman')
  })
  it('finds direct reports by the manager address, active only', () => {
    const team = [person(), person({ id: '2', email: 'b@k7computing.com', status: 'left' }), person({ id: '3', email: 'c@k7computing.com', managerEmail: 'someone@k7computing.com' })]
    expect(reportsOf('ARUN@k7computing.com', team).map((p) => p.id)).toEqual(['1'])
  })
})

describe('who sees a track, whom an assignment reaches (decisions 3, 7)', () => {
  it('opens a published track to its departments without case, or to everyone', () => {
    const p = person({ department: 'customer support' })
    expect(trackOpenTo({ status: 'published', departments: [] }, p)).toBe(true)
    expect(trackOpenTo({ status: 'published', departments: ['Customer Support'] }, p)).toBe(true)
    expect(trackOpenTo({ status: 'published', departments: ['Sales'] }, p)).toBe(false)
    expect(trackOpenTo({ status: 'draft', departments: [] }, p)).toBe(false)
    expect(trackOpenTo({ status: 'published', departments: ['Sales'] }, person({ department: '' }))).toBe(false)
  })
  it('reaches everyone, departments or named people, and never a leaver', () => {
    const p = person()
    expect(assignmentReaches(assignment(), p)).toBe(true)
    expect(assignmentReaches(assignment({ audience: 'departments', departments: ['CUSTOMER SUPPORT'] }), p)).toBe(true)
    expect(assignmentReaches(assignment({ audience: 'departments', departments: ['Sales'] }), p)).toBe(false)
    expect(assignmentReaches(assignment({ audience: 'people', people: ['1'] }), p)).toBe(true)
    expect(assignmentReaches(assignment({ audience: 'people', people: ['2'] }), p)).toBe(false)
    expect(assignmentReaches(assignment(), person({ status: 'left' }))).toBe(false)
  })
})

describe('when an assignment is due', () => {
  it('counts days from when it reached the person: the later of the assignment and their start', () => {
    const st = assignStanding(assignment(), person(), [], S, NOW)
    expect(st.reachedAt).toBe('2026-12-01T09:00:00.000Z')
    expect(st.dueAt).toBe(addDays('2026-12-01T09:00:00.000Z', 30))
    expect(st.state).toBe('due')
    const joiner = assignStanding(assignment(), person({ joinedOn: '2026-12-05T00:00:00.000Z' }), [], S, NOW)
    expect(joiner.reachedAt).toBe('2026-12-05T00:00:00.000Z')
  })
  it('goes due soon inside the window and overdue after the date', () => {
    expect(assignStanding(assignment({ dueDays: 10 }), person(), [], S, NOW).state).toBe('dueSoon')
    expect(assignStanding(assignment({ dueDays: 3 }), person(), [], S, NOW).state).toBe('overdue')
  })
  it('keeps a dated assignment on its date, and gives a later arrival the new-joiner days', () => {
    const a = assignment({ dueMode: 'date', dueDate: '2026-12-31T00:00:00.000Z' })
    expect(assignStanding(a, person(), [], S, NOW).dueAt).toBe('2026-12-31T23:59:59.000Z')
    const late = assignStanding(assignment({ dueMode: 'date', dueDate: '2026-12-03T00:00:00.000Z' }), person({ joinedOn: '2026-12-06T00:00:00.000Z' }), [], S, NOW)
    expect(late.dueAt).toBe(addDays('2026-12-06T00:00:00.000Z', S.newJoinerDays))
    expect(late.state).toBe('due')
  })
  it('is done by any completion of a one-off assignment, even one before it, unless a newer version is asked for', () => {
    expect(assignStanding(assignment(), person(), [done('2026-06-01T00:00:00.000Z')], S, NOW).state).toBe('done')
    expect(assignStanding(assignment({ minVersion: 2 }), person(), [done('2026-06-01T00:00:00.000Z')], S, NOW).state).toBe('due')
    expect(assignStanding(assignment({ minVersion: 2 }), person(), [done('2026-12-02T00:00:00.000Z', { courseVersion: 2 })], S, NOW).state).toBe('done')
  })
  it('comes due again after each completion of a recurring assignment, with a new cycle', () => {
    const a = assignment({ recurMonths: 12 })
    const recent = assignStanding(a, person(), [done('2026-03-01T00:00:00.000Z')], S, NOW)
    expect(recent.state).toBe('done')
    expect(recent.dueAt.slice(0, 10)).toBe('2027-03-01')
    const lapsing = assignStanding(a, person(), [done('2025-12-10T00:00:00.000Z')], S, NOW)
    expect(lapsing.state).toBe('dueSoon')
    expect(lapsing.cycle).toBe('2026-12-10')
    expect(assignStanding(a, person(), [done('2025-11-01T00:00:00.000Z')], S, NOW).state).toBe('overdue')
    expect(noticeKey('overdue', '9', '1', lapsing.cycle)).toBe('overdue:9:1:2026-12-10')
    expect(noticeKey('assigned', '9', '1', lapsing.cycle)).toBe('assigned:9:1')
  })
  it('leaves out the due-soon notice when the assigned notice came inside the window', () => {
    // Assigned within 7 days on the 7th: the assigned notice says the 14th, inside the 7-day window.
    const short = assignStanding(assignment({ dueDays: 7, createdAt: NOW.toISOString() }), person(), [], S, NOW)
    expect(short.state).toBe('dueSoon')
    expect(dueSoonCovered(NOW.toISOString(), short, S.dueSoonDays)).toBe(true)
    // Assigned 30 days ahead on the 1st and now inside the window: the notice is news.
    const long = assignStanding(assignment({ dueDays: 10 }), person(), [], S, NOW)
    expect(long.state).toBe('dueSoon')
    expect(dueSoonCovered('2026-12-01T09:00:00.000Z', long, S.dueSoonDays)).toBe(false)
    // Nobody was told yet (the notice key is unsent): not covered.
    expect(dueSoonCovered(null, short, S.dueSoonDays)).toBe(false)
    // A recurring assignment's next cycle: the assigned notice went a year before.
    const lapsing = assignStanding(assignment({ recurMonths: 12 }), person(), [done('2025-12-10T00:00:00.000Z')], S, NOW)
    expect(dueSoonCovered('2025-11-20T09:00:00.000Z', lapsing, S.dueSoonDays)).toBe(false)
  })
  it('checks the desk form', () => {
    const ok = { courseId: '5', audience: 'everyone' as const, departments: [], people: [], dueMode: 'days' as const, dueDate: null, dueDays: 30, recurMonths: null, minVersion: null, note: '' }
    expect(assignmentProblem(ok, NOW)).toBeNull()
    expect(assignmentProblem({ ...ok, audience: 'departments' }, NOW)).toMatch(/department/)
    expect(assignmentProblem({ ...ok, dueMode: 'date', dueDate: '2026-12-01T00:00:00.000Z' }, NOW)).toMatch(/passed/)
    expect(assignmentProblem({ ...ok, recurMonths: 0 }, NOW)).toMatch(/Repeat/)
  })
})

describe('the standing on a course (decision 8)', () => {
  const rules = courseRules(course(), S.training)
  it('completes a course without a test when every module is read', () => {
    const mods = [mod('1'), mod('2')]
    expect(learnStanding(course(), mods, [prog('1')], [], rules, 0, []).state).toBe('inProgress')
    const all = learnStanding(course(), mods, [prog('1'), prog('2')], [], rules, 0, [])
    expect(all.complete).toBe(true)
    expect(all.state).toBe('complete')
    expect(learnStanding(course(), mods, [], [], rules, 0, []).state).toBe('notStarted')
  })
  it('reads a test course on the partner engine: ready, failed, passed', () => {
    const c = course({ assessment: 'test' })
    const mods = [mod('1')]
    expect(learnStanding(c, mods, [prog('1')], [], rules, 5, []).state).toBe('testReady')
    const fail: Attempt = { id: 'a', userId: '1', userName: '', orgId: '', courseId: '5', courseVersion: 1, status: 'submitted', startedAt: '2026-12-03T00:00:00.000Z', expiresAt: null, submittedAt: '2026-12-03T00:10:00.000Z', seed: '', paper: [], answers: {}, score: 40, correct: 4, total: 10, passed: false, passMark: 70, showAnswers: true, createdAt: '' }
    expect(learnStanding(c, mods, [prog('1')], [fail], rules, 5, []).state).toBe('failed')
    expect(learnStanding(c, mods, [prog('1')], [fail, { ...fail, id: 'b', score: 90, passed: true }], rules, 5, []).state).toBe('complete')
  })
})

describe('compliance and the CSV', () => {
  it('groups by department with a total and a done rate', () => {
    const r = complianceByDepartment([
      { person: { department: 'Sales' }, standing: { state: 'done' } },
      { person: { department: 'sales' }, standing: { state: 'overdue' } },
      { person: { department: '' }, standing: { state: 'dueSoon' } },
    ])
    expect(r.rows).toEqual([
      { department: 'No department', reached: 1, done: 0, dueSoon: 1, overdue: 0, rate: 0 },
      { department: 'Sales', reached: 2, done: 1, dueSoon: 0, overdue: 1, rate: 50 },
    ])
    expect(r.total).toMatchObject({ reached: 3, done: 1, rate: 33 })
  })
  it('quotes cells and defuses formulas', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('=SUM(A1)')).toBe(`"'=SUM(A1)"`)
    expect(toCsv([['x', 1]])).toBe('﻿x,1\r\n')
  })
})

describe('certificates (decision 4)', () => {
  it('numbers K7L- with six symbols and parses what people type', () => {
    const n = lCertificateNumber(new Uint8Array([0, 1, 2, 3, 4, 5]))
    expect(n).toBe('K7L-234567')
    expect(parseLCertNumber(' k7l 234567 ')).toBe('K7L-234567')
    expect(parseLCertNumber('234567')).toBe('K7L-234567')
    expect(parseLCertNumber('K7L-O1IL00')).toBeNull()
    expect(parseLCertNumber('K7P-C-234567')).toBeNull()
  })
  it('takes the course validity, else the setting; 0 never expires', () => {
    expect(validityFor({ validityMonths: null }, S.certificates)).toBe(24)
    expect(validityFor({ validityMonths: 6 }, S.certificates)).toBe(6)
    expect(validityFor({ validityMonths: 0 }, S.certificates)).toBeNull()
  })
  it('issues on a pass unless a current certificate stands outside the reminder window', () => {
    const current = { status: 'valid' as const, expiresAt: '2027-12-01T00:00:00.000Z', courseId: '5' }
    expect(shouldIssue([], '5', [30], NOW)).toEqual({ issue: true, supersede: false })
    expect(shouldIssue([current], '5', [30], NOW)).toEqual({ issue: false, supersede: false })
    expect(shouldIssue([{ ...current, expiresAt: '2026-12-20T00:00:00.000Z' }], '5', [30], NOW)).toEqual({ issue: true, supersede: true })
    expect(shouldIssue([{ ...current, expiresAt: null }], '5', [30], NOW)).toEqual({ issue: false, supersede: false })
  })
})
