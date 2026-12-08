import { certificateState, expiryFrom, isCurrent, reminderDue, scoreBand, shouldIssueIndividual } from '@/lib/partner/certificates-model'
import { bestAttempt, courseStanding, latestPass, moduleComplete, normaliseTrainingSettings, parseCsv, requiredShareFor, sortContent, toAttempt, toCourse, toModule, toProgress, type Attempt, type Course, type CourseRules, type CourseStanding, type Module, type Progress, type TestState, type TrainingSettings } from '@/lib/partner/training-model'

/* The employee learning portal as the code reads it (docs/learning-portal/01-build-plan.md). Everything here is pure and tested
   without a tenant; the library files beside it read and write. The engine is the partner portal's (decision 9): the watched
   ranges, the unlock rule, the draw, the grading and the standing come from `src/lib/partner/training-model.ts`, and the rows
   here are mapped onto its types with `userId` the person and `orgId` empty. What is the employee portal's own: the people
   (decision 2), who sees a track (decision 7), a course without a test and the module completed by reading (decision 8), the
   completion record, assignments with their due dates and recurrence (decision 3), the certificate's number and validity
   (decision 4), and the settings. */

type Raw = Record<string, unknown>
const s = (v: unknown): string => (v === null || v === undefined ? '' : String(v))
const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0)
const nOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null)
const d = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const relId = (v: unknown): string => s(typeof v === 'object' && v !== null ? (v as Raw).id : v)
const relDoc = (v: unknown): Raw | null => (typeof v === 'object' && v !== null ? (v as Raw) : null)
const DAY = 24 * 3600 * 1000

export const LEARNING = '/learning'
export const DESK = '/learning/desk'

/* ---------- Words that compare ---------- */

export const normEmail = (v: unknown): string => s(v).trim().toLowerCase()
export const emailOk = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
/** Department names compare without case or extra spaces: HR's "Customer  Support" is the track's "customer support". */
export const deptKey = (v: unknown): string => s(v).trim().replace(/\s+/g, ' ').toLowerCase()
export const sameDept = (a: unknown, b: unknown): boolean => deptKey(a) !== '' && deptKey(a) === deptKey(b)
export const cleanDept = (v: unknown): string => s(v).trim().replace(/\s+/g, ' ')

/* ---------- Settings (global `learning-settings`) ---------- */

export const STAFF_ROLES = ['learningAdmin', 'learningReporter'] as const
export type StaffRole = (typeof STAFF_ROLES)[number]
export const STAFF_ROLE_LABEL: Record<StaffRole, string> = { learningAdmin: 'Learning admin', learningReporter: 'Learning reporter' }

export type StaffMember = { email: string; name: string; roles: StaffRole[] }

export type LearningCertSettings = { validityMonths: number; reminderDays: number[]; meritFrom: number; distinctionFrom: number; issuer: string }

export type LearningSettings = {
  staff: StaffMember[]
  /** Development sign-ins hold every L&D role while this is on; never in production. */
  devStaffPass: boolean
  departments: string[]
  training: TrainingSettings
  /** An assignment is *due soon* this many days before its date. */
  dueSoonDays: number
  /** A person who reaches a dated assignment after its date (a new joiner) gets this many days from then. */
  newJoinerDays: number
  /** Overdue notices also go to the person's manager. */
  notifyManagers: boolean
  emailEnabled: boolean
  certificates: LearningCertSettings
}

export const DEFAULT_LEARNING_SETTINGS: LearningSettings = {
  staff: [],
  devStaffPass: true,
  departments: ['Sales', 'Pre-sales', 'Customer Support', 'Engineering', 'K7 Labs', 'Marketing', 'Finance', 'Human Resources', 'Operations'],
  training: { watchShare: 0.9, passMark: 70, timeLimitMinutes: 20, questionsPerTest: 10, showAnswers: true },
  dueSoonDays: 7,
  newJoinerDays: 14,
  notifyManagers: true,
  emailEnabled: true,
  certificates: { validityMonths: 24, reminderDays: [30], meritFrom: 85, distinctionFrom: 95, issuer: 'K7 Computing Private Limited' },
}

const int = (v: unknown, dflt: number, min: number, max: number): number => {
  const x = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(x) && x >= min && x <= max ? Math.round(x) : dflt
}

export const parseDays = (v: unknown): number[] => {
  const raw: unknown[] = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\s,;]+/) : []
  const days = raw.map((x) => (typeof x === 'object' && x !== null ? (x as Raw).days : x)).map(Number).filter((x) => Number.isInteger(x) && x >= 1 && x <= 365)
  return [...new Set(days)].sort((a, b) => b - a).slice(0, 5)
}

export const normaliseLearningSettings = (r: Raw | null | undefined): LearningSettings => {
  const D = DEFAULT_LEARNING_SETTINGS
  const x = r ?? {}
  const staffRaw = Array.isArray(x.staff) ? (x.staff as unknown[]) : []
  const staff: StaffMember[] = []
  for (const row of staffRaw) {
    const o = relDoc(row)
    if (!o) continue
    const email = normEmail(o.email)
    if (!emailOk(email) || staff.some((m) => m.email === email)) continue
    const roles = (Array.isArray(o.roles) ? o.roles : []).map(String).filter((q): q is StaffRole => (STAFF_ROLES as readonly string[]).includes(q))
    staff.push({ email, name: s(o.name).trim(), roles: [...new Set(roles)] })
  }
  const depts = (Array.isArray(x.departments) ? x.departments : []).map((q) => cleanDept(typeof q === 'object' && q !== null ? (q as Raw).name : q)).filter(Boolean)
  const uniqueDepts = depts.filter((q, i) => depts.findIndex((o) => sameDept(o, q)) === i)
  const c = relDoc(x.certificates) ?? {}
  const merit = int(c.meritFrom, D.certificates.meritFrom, 1, 100)
  const reminders = parseDays(c.reminderDays)
  return {
    staff,
    devStaffPass: typeof x.devStaffPass === 'boolean' ? x.devStaffPass : D.devStaffPass,
    departments: Array.isArray(x.departments) && x.departments.length ? uniqueDepts : [...D.departments],
    training: normaliseTrainingSettings(relDoc(x.training)),
    dueSoonDays: int(x.dueSoonDays, D.dueSoonDays, 1, 60),
    newJoinerDays: int(x.newJoinerDays, D.newJoinerDays, 1, 180),
    notifyManagers: typeof x.notifyManagers === 'boolean' ? x.notifyManagers : D.notifyManagers,
    emailEnabled: typeof x.emailEnabled === 'boolean' ? x.emailEnabled : D.emailEnabled,
    certificates: {
      validityMonths: int(c.validityMonths, D.certificates.validityMonths, 1, 120),
      reminderDays: reminders.length ? reminders : [...D.certificates.reminderDays],
      meritFrom: merit,
      distinctionFrom: Math.max(merit, int(c.distinctionFrom, D.certificates.distinctionFrom, 1, 100)),
      issuer: s(c.issuer).trim() || D.certificates.issuer,
    },
  }
}

/** The L&D roles of a signed-in person: their row on the staff list; in development, every role while the pass is on. */
export const staffRolesFor = (email: string, st: Pick<LearningSettings, 'staff' | 'devStaffPass'>, o: { dev: boolean; production: boolean }): StaffRole[] => {
  const row = st.staff.find((m) => m.email === normEmail(email))
  if (row) return row.roles
  return o.dev && st.devStaffPass && !o.production ? [...STAFF_ROLES] : []
}

/* ---------- People (decision 2) ---------- */

export const PERSON_STATUSES = ['active', 'left'] as const
export type PersonStatus = (typeof PERSON_STATUSES)[number]
export const PERSON_SOURCES = ['signIn', 'import', 'desk'] as const
export type PersonSource = (typeof PERSON_SOURCES)[number]

export type Person = {
  id: string
  email: string
  name: string
  employeeId: string
  department: string
  designation: string
  location: string
  managerEmail: string
  status: PersonStatus
  /** The joining date from HR; blank: the day the row was made. Dated assignments reach a person no earlier than this. */
  joinedOn: string | null
  source: PersonSource
  lastSignIn: string | null
  createdAt: string
}

export const toPerson = (x: Raw): Person => ({
  id: s(x.id),
  email: normEmail(x.email),
  name: s(x.name),
  employeeId: s(x.employeeId),
  department: cleanDept(x.department),
  designation: s(x.designation),
  location: s(x.location),
  managerEmail: normEmail(x.managerEmail),
  status: x.status === 'left' ? 'left' : 'active',
  joinedOn: d(x.joinedOn),
  source: (PERSON_SOURCES as readonly string[]).includes(s(x.source)) ? (s(x.source) as PersonSource) : 'signIn',
  lastSignIn: d(x.lastSignIn),
  createdAt: s(x.createdAt),
})

export const personLabel = (p: Pick<Person, 'name' | 'email'>): string => p.name || p.email

/** The day a person counts from: HR's joining date, else the day the row was made. */
export const personStart = (p: Pick<Person, 'joinedOn' | 'createdAt'>): string => p.joinedOn || p.createdAt || new Date(0).toISOString()

/** Name from an address when Microsoft gave none: `priya.raman@` → Priya Raman. */
export const nameFromEmail = (email: string): string =>
  normEmail(email)
    .split('@')[0]!
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(' ')

/** One row of the HR file; `status` is null when the file gave none (a new row is then active, an existing one keeps its own). */
export type PersonInput = { email: string; name: string; employeeId: string; department: string; designation: string; location: string; managerEmail: string; joinedOn: string | null; status: PersonStatus | null }

export const PEOPLE_CSV_COLUMNS = ['email', 'name', 'employeeId', 'department', 'designation', 'location', 'managerEmail', 'joinedOn', 'status'] as const
export const PEOPLE_CSV_TEMPLATE = [
  PEOPLE_CSV_COLUMNS.join(','),
  'priya.raman@k7computing.com,Priya Raman,K7-1042,Customer Support,Support Engineer,Chennai,arun.kumar@k7computing.com,2024-06-03,active',
  'arun.kumar@k7computing.com,Arun Kumar,K7-0311,Customer Support,Support Manager,Chennai,,2019-02-11,active',
  'former.person@k7computing.com,Former Person,K7-0999,Sales,Account Manager,Mumbai,,2021-01-04,left',
].join('\n')

const HEADER_ALIAS: Record<string, (typeof PEOPLE_CSV_COLUMNS)[number]> = {
  email: 'email',
  'work email': 'email',
  workemail: 'email',
  'email address': 'email',
  mail: 'email',
  name: 'name',
  'full name': 'name',
  fullname: 'name',
  'employee name': 'name',
  employeeid: 'employeeId',
  'employee id': 'employeeId',
  'emp id': 'employeeId',
  empid: 'employeeId',
  'employee code': 'employeeId',
  department: 'department',
  dept: 'department',
  team: 'department',
  designation: 'designation',
  title: 'designation',
  'job title': 'designation',
  role: 'designation',
  location: 'location',
  office: 'location',
  manageremail: 'managerEmail',
  'manager email': 'managerEmail',
  manager: 'managerEmail',
  'reporting manager email': 'managerEmail',
  'reports to': 'managerEmail',
  joinedon: 'joinedOn',
  'joined on': 'joinedOn',
  'date of joining': 'joinedOn',
  doj: 'joinedOn',
  'joining date': 'joinedOn',
  status: 'status',
  'employment status': 'status',
}

/** A date as HR sends it: 2024-06-03, 03-06-2024 or 03/06/2024 (day first, the Indian way). Null when blank or unreadable. */
export const parseHrDate = (raw: string): string | null | 'bad' => {
  const t = raw.trim()
  if (!t) return null
  let y: number, m: number, dd: number
  let mm = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t)
  if (mm) [y, m, dd] = [Number(mm[1]), Number(mm[2]), Number(mm[3])]
  else if ((mm = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t))) [dd, m, y] = [Number(mm[1]), Number(mm[2]), Number(mm[3])]
  else return 'bad'
  const dt = new Date(Date.UTC(y, m - 1, dd))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== dd) return 'bad'
  return dt.toISOString()
}

export type PeopleImport = { rows: PersonInput[]; errors: { line: number; message: string }[] }

/** The HR export as a CSV: a header row with at least `email` (aliases accepted: *Work email*, *Emp ID*, *Reports to* …), then
    one person per row. A row is refused with its line for a bad address, a bad date, a manager address that is not one, or an
    email given twice; the good rows are kept. A status of *left* (or *inactive*, *exited*, *resigned* …) marks a leaver, any
    other is active, and a blank one changes nothing. */
export const parsePeopleCsv = (text: string): PeopleImport => {
  const rows = parseCsv(text)
  const out: PeopleImport = { rows: [], errors: [] }
  if (!rows.length) return { rows: [], errors: [{ line: 0, message: 'The file is empty.' }] }
  const header = rows[0]!.map((h) => HEADER_ALIAS[h.trim().toLowerCase().replace(/[_]+/g, ' ').replace(/\s+/g, ' ')] ?? HEADER_ALIAS[h.trim().toLowerCase().replace(/[\s_]+/g, '')] ?? null)
  if (!header.includes('email')) return { rows: [], errors: [{ line: 1, message: `The header has no email column; the template's columns are ${PEOPLE_CSV_COLUMNS.join(', ')}.` }] }
  const seen = new Set<string>()
  for (let r = 1; r < rows.length; r++) {
    const line = r + 1
    const row = rows[r]!
    const get = (k: (typeof PEOPLE_CSV_COLUMNS)[number]): string => {
      const i = header.indexOf(k)
      return i >= 0 ? (row[i] ?? '').trim() : ''
    }
    const email = normEmail(get('email'))
    if (!emailOk(email)) {
      out.errors.push({ line, message: `"${get('email')}" is not an email address.` })
      continue
    }
    if (seen.has(email)) {
      out.errors.push({ line, message: `${email} is given twice; the first row is kept.` })
      continue
    }
    const manager = normEmail(get('managerEmail'))
    if (manager && !emailOk(manager)) {
      out.errors.push({ line, message: `The manager "${get('managerEmail')}" is not an email address.` })
      continue
    }
    if (manager === email) {
      out.errors.push({ line, message: `${email} is given as their own manager.` })
      continue
    }
    const joined = parseHrDate(get('joinedOn'))
    if (joined === 'bad') {
      out.errors.push({ line, message: `"${get('joinedOn')}" is not a date (2024-06-03 or 03-06-2024).` })
      continue
    }
    seen.add(email)
    const st = get('status').toLowerCase()
    out.rows.push({ email, name: get('name'), employeeId: get('employeeId'), department: cleanDept(get('department')), designation: get('designation'), location: get('location'), managerEmail: manager, joinedOn: joined, status: !st ? null : /^(left|inactive|exited|resigned|terminated|relieved|separated)$/.test(st) ? 'left' : 'active' })
  }
  return out
}

/** What an import changes on an existing row: only the columns the file filled (a blank cell never clears a value). */
export const importChanges = (p: Person, row: PersonInput, filled: Set<keyof PersonInput>): Partial<PersonInput> => {
  const out: Partial<PersonInput> = {}
  for (const k of PEOPLE_CSV_COLUMNS) {
    if (k === 'email' || !filled.has(k)) continue
    const now = k === 'joinedOn' ? (p.joinedOn ? p.joinedOn.slice(0, 10) : null) : p[k]
    const next = k === 'joinedOn' ? (row.joinedOn ? row.joinedOn.slice(0, 10) : null) : row[k]
    if (k === 'department' ? !sameDept(now, next) && Boolean(next) : now !== next && next !== '' && next !== null) (out as Record<string, unknown>)[k] = row[k]
  }
  return out
}

/** The columns a row actually filled, so a short HR file updates only what it carries. */
export const filledColumns = (row: PersonInput): Set<keyof PersonInput> => {
  const f = new Set<keyof PersonInput>()
  for (const k of PEOPLE_CSV_COLUMNS) if (row[k] !== '' && row[k] !== null) f.add(k)
  return f
}

/** Direct reports: the people whose manager is this address. */
export const reportsOf = (managerEmail: string, people: Person[]): Person[] => people.filter((p) => p.managerEmail && p.managerEmail === normEmail(managerEmail) && p.status === 'active')

/* ---------- Content (decisions 1, 7, 8) ---------- */

export type ContentStatus = 'draft' | 'published' | 'retired'
export type LTrack = { id: string; key: string; name: string; description: string; departments: string[]; order: number; status: ContentStatus }
export type Assessment = 'test' | 'none'
export type LCourse = Course & { assessment: Assessment; certifying: boolean; validityMonths: number | null; copiedFrom: string }
export type LModule = Module & { link: string }

const contentStatus = (v: unknown): ContentStatus => (v === 'published' ? 'published' : v === 'retired' ? 'retired' : 'draft')

export const toLTrack = (x: Raw): LTrack => ({
  id: s(x.id),
  key: s(x.key),
  name: s(x.name),
  description: s(x.description),
  departments: (Array.isArray(x.departments) ? x.departments : []).map(cleanDept).filter(Boolean),
  order: n(x.order),
  status: contentStatus(x.status),
})

export const toLCourse = (x: Raw): LCourse => ({ ...toCourse(x), assessment: x.assessment === 'none' ? 'none' : 'test', certifying: Boolean(x.certifying), validityMonths: nOrNull(x.validityMonths), copiedFrom: s(x.copiedFrom) })

/** The partner reader with the employee module's file collection and its outside link. */
export const toLModule = (x: Raw): LModule => ({ ...toModule(x), link: safeLink(s(x.link)) })

/** Only http(s) links leave the portal. */
export const safeLink = (v: string): string => (/^https?:\/\/[^\s]+$/i.test(v.trim()) ? v.trim() : '')

/** Decision 7: a published track shows to everyone when it names no department, else to the people in one it names. */
export const trackOpenTo = (t: Pick<LTrack, 'departments' | 'status'>, p: Pick<Person, 'department'>): boolean => t.status === 'published' && (t.departments.length === 0 || t.departments.some((dep) => sameDept(dep, p.department)))

/* ---------- Records ---------- */

export type ProgressVia = 'watched' | 'read'
export type LProgress = Progress & { via: ProgressVia }
export const toLProgress = (x: Raw): LProgress => ({ ...toProgress({ ...x, user: x.person, org: '' }), via: x.via === 'read' ? 'read' : 'watched' })
/** One row per module even if the store ever holds two (a race before the unique index): the completed one, else the most watched. */
export const dedupeProgress = (rows: LProgress[]): LProgress[] => {
  const by = new Map<string, LProgress>()
  for (const r of rows) {
    const had = by.get(r.moduleId)
    if (!had || (!had.completedAt && (r.completedAt || r.share > had.share))) by.set(r.moduleId, r)
  }
  return [...by.values()]
}
export const toLAttempt = (x: Raw): Attempt => ({ ...toAttempt({ ...x, user: x.person, userName: x.personName, org: '' }) })

export type CompletionVia = 'test' | 'modules'
export type Completion = { id: string; personId: string; courseId: string; courseVersion: number; completedAt: string; via: CompletionVia; attemptId: string; score: number | null }
export const toCompletion = (x: Raw): Completion => ({ id: s(x.id), personId: relId(x.person), courseId: relId(x.course), courseVersion: Math.max(1, Math.round(n(x.courseVersion) || 1)), completedAt: s(x.completedAt), via: x.via === 'modules' ? 'modules' : 'test', attemptId: relId(x.attempt), score: nOrNull(x.score) })
export const latestCompletion = (rows: Completion[]): Completion | null => [...rows].sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0] ?? null

/* ---------- The learner's standing on a course ---------- */

export type LearnState = 'notStarted' | 'inProgress' | 'testReady' | 'failed' | 'complete' | 'recertify' | 'locked'
export const LEARN_STATE_LABEL: Record<LearnState, string> = { notStarted: 'Not started', inProgress: 'In progress', testReady: 'Test ready', failed: 'Not passed yet', complete: 'Complete', recertify: 'Recertify', locked: 'Locked' }

export type LStanding = CourseStanding & { assessment: Assessment; state: LearnState; complete: boolean; completion: Completion | null; modulesComplete: Set<string> }

/** Which published modules are complete: watched to the share, or read (a module without a playable video). */
export const completedModules = (modules: LModule[], progress: LProgress[], rules: Pick<CourseRules, 'requiredShare'>): Set<string> => {
  const byModule = new Map(progress.map((p) => [p.moduleId, p]))
  const out = new Set<string>()
  for (const m of modules.filter((x) => x.status === 'published')) {
    const p = byModule.get(m.id)
    if (p?.completedAt || (p && moduleComplete(p.share, requiredShareFor(m, rules), p.duration))) out.add(m.id)
  }
  return out
}

/** Decision 8 on the partner engine: a course with a test stands as the partner standing says, complete once passed; a course
    without one is complete once every published module is (or a completion row says so). `cert` is the learner's current
    certificate for the course, which turns a lapsing one into *recertify*. */
export const learnStanding = (course: Pick<LCourse, 'version' | 'assessment'>, modules: LModule[], progress: LProgress[], attempts: Attempt[], rules: CourseRules, bankSize: number, completions: Completion[], cert: CourseStanding['certificate'] = null): LStanding => {
  const live = sortContent(modules.filter((m) => m.status === 'published'))
  const done = completedModules(live, progress, rules)
  // The partner standing decides completion by share alone; a read module carries completedAt, which it honours too.
  const base = courseStanding(course, live, progress, attempts, rules, bankSize, cert)
  const completion = latestCompletion(completions)
  const started = base.modulesDone > 0 || base.watchedShare > 0 || attempts.length > 0 || progress.length > 0
  if (course.assessment === 'none') {
    const allDone = live.length > 0 && live.every((m) => done.has(m.id))
    const complete = Boolean(completion) || allDone
    const lapsed = cert !== null && (cert.state === 'expiring' || cert.state === 'expired' || cert.state === 'revoked')
    const state: LearnState = complete ? (lapsed ? 'recertify' : 'complete') : started ? 'inProgress' : 'notStarted'
    return { ...base, test: complete ? 'passed' : 'locked', assessment: 'none', state, complete, completion, modulesComplete: done }
  }
  const state: LearnState = base.test === 'passed' ? 'complete' : base.test === 'recertify' ? 'recertify' : base.test === 'failed' ? 'failed' : base.test === 'ready' ? 'testReady' : started ? 'inProgress' : 'notStarted'
  return { ...base, assessment: 'test', state, complete: base.test === 'passed' || base.test === 'recertify' || Boolean(completion), completion, modulesComplete: done }
}

/** Whether every published module is complete once this one is added (for the completion of a course without a test). */
export const allModulesDone = (modules: LModule[], done: Set<string>): boolean => {
  const live = modules.filter((m) => m.status === 'published')
  return live.length > 0 && live.every((m) => done.has(m.id))
}

/** A module the learner completes by marking it read: no playable video (reading, an outside link, files). */
export const readOnlyModule = (m: Pick<LModule, 'video'>): boolean => m.video === null

export const standingWords = (st: LStanding): string =>
  st.state === 'complete'
    ? st.assessment === 'test' && st.pass
      ? `Passed · ${st.pass.score ?? 0}%`
      : 'Complete'
    : st.state === 'recertify'
      ? 'Certificate lapsing · recertify'
      : st.state === 'failed'
        ? `Not passed · best ${st.best?.score ?? 0}%`
        : st.state === 'testReady'
          ? 'Modules done · test ready'
          : st.state === 'notStarted'
            ? 'Not started'
            : `${st.modulesDone} of ${st.modulesTotal} modules`

/** The one action a course row offers. */
export const nextAction = (st: LStanding): string => (st.state === 'complete' ? 'Open' : st.state === 'recertify' ? 'Recertify' : st.state === 'testReady' ? 'Take the test' : st.state === 'failed' ? 'Retake the test' : st.state === 'notStarted' ? 'Start' : 'Continue')

export const testStateFor = (st: LStanding): TestState => (st.assessment === 'none' ? (st.complete ? 'passed' : 'locked') : st.test)

/* ---------- Assignments (decision 3) ---------- */

export const AUDIENCES = ['everyone', 'departments', 'people'] as const
export type Audience = (typeof AUDIENCES)[number]
export const AUDIENCE_LABEL: Record<Audience, string> = { everyone: 'Everyone', departments: 'Departments', people: 'Named people' }

export type Assignment = {
  id: string
  courseId: string
  courseTitle: string
  audience: Audience
  departments: string[]
  people: string[]
  dueMode: 'date' | 'days'
  dueDate: string | null
  dueDays: number
  /** Repeat every N months after each completion; null: once. */
  recurMonths: number | null
  /** Only completions on this course version or later count; null: any. */
  minVersion: number | null
  note: string
  status: 'active' | 'closed'
  createdAt: string
  createdBy: string
  closedAt: string | null
}

export const toAssignment = (x: Raw): Assignment => {
  const course = relDoc(x.course)
  return {
    id: s(x.id),
    courseId: relId(x.course),
    courseTitle: s(course?.title) || s(x.courseTitle),
    audience: (AUDIENCES as readonly string[]).includes(s(x.audience)) ? (s(x.audience) as Audience) : 'everyone',
    departments: (Array.isArray(x.departments) ? x.departments : []).map(cleanDept).filter(Boolean),
    people: (Array.isArray(x.people) ? x.people : []).map(relId).filter(Boolean),
    dueMode: x.dueMode === 'date' ? 'date' : 'days',
    dueDate: d(x.dueDate),
    dueDays: Math.max(1, Math.round(n(x.dueDays) || 30)),
    recurMonths: nOrNull(x.recurMonths) && Number(x.recurMonths) >= 1 ? Math.round(Number(x.recurMonths)) : null,
    minVersion: nOrNull(x.minVersion) && Number(x.minVersion) >= 1 ? Math.round(Number(x.minVersion)) : null,
    note: s(x.note),
    status: x.status === 'closed' ? 'closed' : 'active',
    createdAt: s(x.createdAt),
    createdBy: s(x.createdBy),
    closedAt: d(x.closedAt),
  }
}

/** Whether an assignment reaches a person: active people only; everyone, their department, or named. */
export const assignmentReaches = (a: Pick<Assignment, 'audience' | 'departments' | 'people'>, p: Pick<Person, 'id' | 'department' | 'status'>): boolean => {
  if (p.status !== 'active') return false
  if (a.audience === 'everyone') return true
  if (a.audience === 'departments') return a.departments.some((dep) => sameDept(dep, p.department))
  return a.people.includes(p.id)
}

export const ASSIGN_STATES = ['done', 'due', 'dueSoon', 'overdue'] as const
export type AssignState = (typeof ASSIGN_STATES)[number]
export const ASSIGN_STATE_LABEL: Record<AssignState, string> = { done: 'Done', due: 'Due', dueSoon: 'Due soon', overdue: 'Overdue' }

export type AssignStanding = { state: AssignState; reachedAt: string; dueAt: string; done: Completion | null; /** Changes with each cycle, so a recurring assignment's notices go again. */ cycle: string; daysLeft: number }

export const addMonths = (iso: string, months: number): string => {
  const d0 = new Date(iso)
  const e = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + months, d0.getUTCDate(), 23, 59, 59, 0))
  if (e.getUTCDate() !== d0.getUTCDate()) e.setUTCDate(0)
  return e.toISOString()
}
/** The end of the day `days` after an instant (UTC), the way a due date reads. */
export const addDays = (iso: string, days: number): string => {
  const d0 = new Date(iso)
  return new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate() + days, 23, 59, 59, 0)).toISOString()
}
const endOfDay = (iso: string): string => addDays(iso, 0)

/** Where one person stands on one assignment today. The assignment reaches them at the later of its creation and their start;
    it is due on its date (a person who reaches it later gets `newJoinerDays` from then) or `dueDays` after reaching them. A
    completion counts when it is on `minVersion` or later and, for a one-off assignment, at any time; for a recurring one the
    newest completion sets the next due date (completion + `recurMonths`), and the cycle is that date. */
export const assignStanding = (a: Pick<Assignment, 'createdAt' | 'dueMode' | 'dueDate' | 'dueDays' | 'recurMonths' | 'minVersion'>, p: Pick<Person, 'joinedOn' | 'createdAt'>, completions: Completion[], st: Pick<LearningSettings, 'dueSoonDays' | 'newJoinerDays'>, now = new Date()): AssignStanding => {
  const start = personStart(p)
  const reachedAt = a.createdAt > start ? a.createdAt : start
  let dueAt: string
  if (a.dueMode === 'date' && a.dueDate) {
    const fixed = endOfDay(a.dueDate)
    dueAt = reachedAt > fixed ? addDays(reachedAt, st.newJoinerDays) : fixed
  } else dueAt = addDays(reachedAt, a.dueDays)
  const counted = completions.filter((c) => !a.minVersion || c.courseVersion >= a.minVersion)
  const last = latestCompletion(counted)
  let done: Completion | null = null
  if (last) {
    if (a.recurMonths) {
      const next = addMonths(last.completedAt, a.recurMonths)
      // The newest completion carries the person into the next cycle: done until the next date nears.
      dueAt = next
      done = last
    } else done = last
  }
  // Whole days to the end of the due day: due on the 21st, read on the 7th, is 14 days; on the 21st itself, 0 (due today).
  const daysLeft = Math.floor((new Date(dueAt).getTime() - now.getTime()) / DAY)
  const recurringOpen = a.recurMonths && done && now.getTime() > new Date(dueAt).getTime() - st.dueSoonDays * DAY
  const state: AssignState = done && !recurringOpen ? 'done' : now.getTime() > new Date(dueAt).getTime() ? 'overdue' : daysLeft <= st.dueSoonDays ? 'dueSoon' : 'due'
  return { state, reachedAt, dueAt, done: state === 'done' ? done : null, cycle: dueAt.slice(0, 10), daysLeft }
}

/** Assignment notices are once per assignment, person and cycle; the key is what the notification row remembers. */
export const noticeKey = (kind: 'assigned' | 'dueSoon' | 'overdue' | 'managerOverdue', assignmentId: string, personId: string, cycle: string): string => `${kind}:${assignmentId}:${personId}${kind === 'assigned' ? '' : `:${cycle}`}`

/** The assigned notice already gave this cycle's due date from inside the due-soon window (a short assignment, a date close by,
    someone reached late): a due-soon notice would repeat it, minutes or a day later, so the sweep leaves it out. A recurring
    assignment's later cycles are not covered, since the assigned notice went once, long before. */
export const dueSoonCovered = (assignedAt: string | null, standing: Pick<AssignStanding, 'dueAt'>, dueSoonDays: number): boolean =>
  !!assignedAt && Math.floor((new Date(standing.dueAt).getTime() - new Date(assignedAt).getTime()) / DAY) <= dueSoonDays

export const dueWords = (a: AssignStanding, now = new Date()): string => {
  if (a.state === 'done') return a.done ? `Done ${dayMonth(a.done.completedAt)}` : 'Done'
  const days = Math.floor((new Date(a.dueAt).getTime() - now.getTime()) / DAY)
  if (days < 0) return `${-days} day${days === -1 ? '' : 's'} overdue`
  if (days === 0) return 'Due today'
  return `Due in ${days} day${days === 1 ? '' : 's'}`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const dayMonth = (iso: string | null): string => {
  if (!iso) return '—'
  const x = new Date(iso)
  return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]}`
}

export const ASSIGN_ORDER: Record<AssignState, number> = { overdue: 0, dueSoon: 1, due: 2, done: 3 }

export const dueText = (a: Pick<Assignment, 'dueMode' | 'dueDate' | 'dueDays' | 'recurMonths'>): string => `${a.dueMode === 'date' && a.dueDate ? `by ${a.dueDate.slice(0, 10).split('-').reverse().join('-')}` : `within ${a.dueDays} days`}${a.recurMonths ? ` · every ${a.recurMonths} months` : ''}`

/** Validates the desk's new-assignment form. */
export type AssignmentInput = { courseId: string; audience: Audience; departments: string[]; people: string[]; dueMode: 'date' | 'days'; dueDate: string | null; dueDays: number; recurMonths: number | null; minVersion: number | null; note: string }
export const assignmentProblem = (a: AssignmentInput, now = new Date()): string | null => {
  if (!/^\d+$/.test(a.courseId)) return 'Choose a course.'
  if (a.audience === 'departments' && !a.departments.length) return 'Name at least one department.'
  if (a.audience === 'people' && !a.people.length) return 'Name at least one person.'
  if (a.dueMode === 'date') {
    if (!a.dueDate) return 'Give the due date.'
    if (endOfDay(a.dueDate) < now.toISOString()) return 'The due date has passed.'
  } else if (!(a.dueDays >= 1 && a.dueDays <= 365)) return 'Give the days between 1 and 365.'
  if (a.recurMonths !== null && !(a.recurMonths >= 1 && a.recurMonths <= 60)) return 'Repeat every 1 to 60 months, or leave it blank.'
  return null
}

/* ---------- Compliance (L6) ---------- */

export type ComplianceRow = { department: string; reached: number; done: number; dueSoon: number; overdue: number; rate: number | null }

/** One row per department (blank: *No department*) plus the total, from each person's standing on one assignment. */
export const complianceByDepartment = (rows: { person: Pick<Person, 'department'>; standing: Pick<AssignStanding, 'state'> }[]): { rows: ComplianceRow[]; total: ComplianceRow } => {
  const by = new Map<string, ComplianceRow>()
  const total: ComplianceRow = { department: 'All', reached: 0, done: 0, dueSoon: 0, overdue: 0, rate: null }
  for (const r of rows) {
    const key = r.person.department || 'No department'
    const k = deptKey(key)
    const row = by.get(k) ?? { department: key, reached: 0, done: 0, dueSoon: 0, overdue: 0, rate: null }
    for (const x of [row, total]) {
      x.reached++
      if (r.standing.state === 'done') x.done++
      if (r.standing.state === 'dueSoon') x.dueSoon++
      if (r.standing.state === 'overdue') x.overdue++
    }
    by.set(k, row)
  }
  const rate = (x: ComplianceRow) => ({ ...x, rate: x.reached ? Math.round((x.done / x.reached) * 100) : null })
  return { rows: [...by.values()].map(rate).sort((a, b) => a.department.localeCompare(b.department)), total: rate(total) }
}

/** RFC 4180 quoting for the CSV exports. */
export const csvCell = (v: unknown): string => {
  const t = s(v)
  return /[",\n\r]/.test(t) || /^[=+\-@]/.test(t) ? `"${(/^[=+\-@]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"` : t
}
export const toCsv = (rows: unknown[][]): string => `﻿${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`

/* ---------- Certificates (decision 4) ---------- */

export const L_CERT_PREFIX = 'K7L-'
export const L_CERT_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
export const L_CERT_NUMBER = /^K7L-([2-9A-HJKMNP-TV-Z]{6})$/
export type LCertStatus = 'valid' | 'expired' | 'revoked' | 'superseded'

export type LCertificate = {
  id: string
  number: string
  status: LCertStatus
  personId: string
  personName: string
  personEmail: string
  department: string
  courseId: string
  courseTitle: string
  courseVersion: number
  trackName: string
  attemptId: string
  score: number | null
  band: string
  issuedAt: string | null
  /** Null: never expires. */
  expiresAt: string | null
  revokedAt: string | null
  revokedReason: string
  revokedBy: string
  supersededBy: string
  reminded: Record<string, string>
  fileId: string
  createdAt: string
}

export const toLCertificate = (x: Raw): LCertificate => {
  const person = relDoc(x.person)
  const reminded = x.reminded && typeof x.reminded === 'object' && !Array.isArray(x.reminded) ? Object.fromEntries(Object.entries(x.reminded as Raw).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, v as string])) : {}
  return {
    id: s(x.id),
    number: s(x.number),
    status: x.status === 'expired' || x.status === 'revoked' || x.status === 'superseded' ? x.status : 'valid',
    personId: relId(x.person),
    personName: s(x.personName) || s(person?.name),
    personEmail: s(x.personEmail) || s(person?.email),
    department: s(x.department),
    courseId: relId(x.course),
    courseTitle: s(x.courseTitle),
    courseVersion: Math.max(1, Math.round(n(x.courseVersion) || 1)),
    trackName: s(x.trackName),
    attemptId: relId(x.attempt),
    score: nOrNull(x.score),
    band: s(x.band),
    issuedAt: d(x.issuedAt),
    expiresAt: d(x.expiresAt),
    revokedAt: d(x.revokedAt),
    revokedReason: s(x.revokedReason),
    revokedBy: s(x.revokedBy),
    supersededBy: s(x.supersededBy),
    reminded,
    fileId: relId(x.file),
    createdAt: s(x.createdAt),
  }
}

export const lCertificateNumber = (bytes: Uint8Array): string => {
  if (bytes.length < 6) throw new Error('six bytes needed')
  let out = ''
  for (let i = 0; i < 6; i++) out += L_CERT_ALPHABET[bytes[i]! % L_CERT_ALPHABET.length]
  return `${L_CERT_PREFIX}${out}`
}

export const parseLCertNumber = (raw: string): string | null => {
  const t = raw.trim().toUpperCase().replace(/\s+/g, '').replace(/[–—]/g, '-')
  const m = /^(?:K7L-?)?([0-9A-Z]{6})$/.exec(t)
  if (!m) return null
  const num = `${L_CERT_PREFIX}${m[1]}`
  return L_CERT_NUMBER.test(num) ? num : null
}

/** The course's validity: its own months; blank, the setting; 0, never expires (null). */
export const validityFor = (c: Pick<LCourse, 'validityMonths'>, st: Pick<LearningCertSettings, 'validityMonths'>): number | null => (c.validityMonths === 0 ? null : c.validityMonths !== null && c.validityMonths >= 1 ? Math.round(c.validityMonths) : st.validityMonths)
export const expiryFor = (issuedAt: string, months: number | null): string | null => (months === null ? null : expiryFrom(issuedAt, months))

export type LCertState = 'valid' | 'expiring' | 'expired' | 'revoked' | 'superseded'
export const L_CERT_STATE_LABEL: Record<LCertState, string> = { valid: 'Valid', expiring: 'Expiring soon', expired: 'Expired', revoked: 'Revoked', superseded: 'Superseded' }
export const lCertState = (c: Pick<LCertificate, 'status' | 'expiresAt'>, reminderDays: number[], now = new Date()): LCertState => certificateState(c, reminderDays, now) as LCertState
export const lCertCurrent = (c: Pick<LCertificate, 'status' | 'expiresAt'>, now = new Date()): boolean => isCurrent(c, now)
export const lReminderDue = (c: Pick<LCertificate, 'status' | 'expiresAt' | 'reminded'>, reminderDays: number[], now = new Date()): number | null => reminderDue(c, reminderDays, now)
export const lScoreBand = (score: number | null, st: Pick<LearningCertSettings, 'meritFrom' | 'distinctionFrom'>): string => (score === null ? 'Complete' : scoreBand(score, st))
export const shouldIssue = (existing: Pick<LCertificate, 'status' | 'expiresAt' | 'courseId'>[], courseId: string, reminderDays: number[], now = new Date()): { issue: boolean; supersede: boolean } =>
  shouldIssueIndividual(
    existing.map((c) => ({ ...c, kind: 'individual' as const })),
    courseId,
    reminderDays,
    now,
  )

/** The learner's current certificate per course (valid or expiring first, else the newest), for the standing. */
export const currentCertByCourse = (certs: LCertificate[]): Map<string, LCertificate> => {
  const out = new Map<string, LCertificate>()
  const sorted = [...certs].sort((a, b) => Number(b.status === 'valid') - Number(a.status === 'valid') || (b.issuedAt ?? '').localeCompare(a.issuedAt ?? ''))
  for (const c of sorted) if (!out.has(c.courseId) && c.status !== 'superseded') out.set(c.courseId, c)
  return out
}

/* ---------- Small words ---------- */

export const pad2 = (x: number): string => String(x).padStart(2, '0')
export { bestAttempt, latestPass }
