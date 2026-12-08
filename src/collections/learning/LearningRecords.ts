import type { CollectionConfig } from 'payload'
import path from 'path'

import { roleAccess } from '../../access/roles'
import { maxUpload, MB } from '../uploadLimit'

/* What the learning portal records (docs/learning-portal/01-build-plan.md §4): the people directory, the watched ranges and read
   modules, the test attempts, the completions (the compliance record), the assignments, the certificates, the bell and the
   trail. Written by `src/lib/learning/` only, after its session checks; read-only in this admin (admins and L&D editors read,
   only admins can change a row by hand). The desk at /learning/desk is where people, assignments and certificates are managed. */

const portalOwned = { create: roleAccess('admin'), delete: roleAccess('admin'), read: roleAccess('learningEditor'), update: roleAccess('admin') }
const GROUP = 'Employee learning'

/** Decision 2: one row per employee, made on the first visit and filled from HR's CSV on the desk. */
export const LearningPeople: CollectionConfig = {
  slug: 'learning-people',
  labels: { singular: 'Person', plural: 'People' },
  access: portalOwned,
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['name', 'email', 'department', 'designation', 'managerEmail', 'status', 'lastSignIn'],
    group: GROUP,
    description: 'The employee directory the learning portal reads: made on a person’s first visit, filled from the HR export on the learning desk (People → Import). Edit people on the desk, not here.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'email', type: 'text', required: true, unique: true, index: true, admin: { width: '40%', description: 'The work address; the sign-in identity, lower case.' } },
        { name: 'name', type: 'text', admin: { width: '35%' } },
        { name: 'employeeId', type: 'text', index: true, admin: { width: '25%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'department', type: 'text', index: true, admin: { width: '34%' } },
        { name: 'designation', type: 'text', admin: { width: '33%' } },
        { name: 'location', type: 'text', admin: { width: '33%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'managerEmail', type: 'text', index: true, admin: { width: '34%', description: 'Their manager’s work address; a manager sees their direct reports on /learning/team.' } },
        { name: 'status', type: 'select', options: [{ label: 'Active', value: 'active' }, { label: 'Left', value: 'left' }], defaultValue: 'active', required: true, index: true, admin: { width: '22%' } },
        { name: 'joinedOn', type: 'date', admin: { width: '22%', description: 'From HR; blank: the day the row was made.' } },
        { name: 'source', type: 'select', options: [{ label: 'First sign-in', value: 'signIn' }, { label: 'HR import', value: 'import' }, { label: 'Learning desk', value: 'desk' }], defaultValue: 'signIn', admin: { width: '22%' } },
      ],
    },
    { name: 'lastSignIn', type: 'date', admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
  ],
  timestamps: true,
}

export const LearningProgress: CollectionConfig = {
  slug: 'learning-progress',
  labels: { singular: 'Module progress', plural: 'Module progress' },
  access: portalOwned,
  admin: { group: GROUP, defaultColumns: ['person', 'module', 'share', 'via', 'completedAt', 'updatedAt'], description: 'One row per person and module: the watched ranges, or read. Written by the portal.' },
  // One row per person and module: the player's flush and another post can race to create it; the second create fails here and
  // the library merges into the first (learn.ts `recordProgress`).
  indexes: [{ fields: ['person', 'module'], unique: true }],
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'person', type: 'relationship', relationTo: 'learning-people', required: true, index: true, admin: { width: '34%' } },
        { name: 'module', type: 'relationship', relationTo: 'learning-modules', required: true, index: true, admin: { width: '33%' } },
        { name: 'course', type: 'relationship', relationTo: 'learning-courses', required: true, index: true, admin: { width: '33%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'courseVersion', type: 'number', defaultValue: 1, admin: { width: '25%' } },
        { name: 'completedAt', type: 'date', index: true, admin: { width: '25%', date: { pickerAppearance: 'dayAndTime' } } },
        { name: 'via', type: 'select', options: [{ label: 'Watched', value: 'watched' }, { label: 'Marked read', value: 'read' }], defaultValue: 'watched', admin: { width: '25%' } },
        { name: 'lastPosition', type: 'number', defaultValue: 0, admin: { width: '25%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'duration', type: 'number', defaultValue: 0, admin: { width: '33%' } },
        { name: 'watched', type: 'number', defaultValue: 0, admin: { width: '33%' } },
        { name: 'share', type: 'number', defaultValue: 0, admin: { width: '34%' } },
      ],
    },
    { name: 'ranges', type: 'json' },
  ],
  timestamps: true,
}

export const LearningAttempts: CollectionConfig = {
  slug: 'learning-attempts',
  labels: { singular: 'Test attempt', plural: 'Test attempts' },
  access: portalOwned,
  admin: { group: GROUP, defaultColumns: ['personName', 'course', 'status', 'score', 'passed', 'startedAt'], description: 'Every test attempt with the paper as drawn and the answers given. Written by the portal.' },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'person', type: 'relationship', relationTo: 'learning-people', required: true, index: true, admin: { width: '34%' } },
        { name: 'personName', type: 'text', admin: { width: '33%' } },
        { name: 'course', type: 'relationship', relationTo: 'learning-courses', required: true, index: true, admin: { width: '33%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'status', type: 'select', options: [{ label: 'Open', value: 'open' }, { label: 'Submitted', value: 'submitted' }, { label: 'Expired', value: 'expired' }], defaultValue: 'open', required: true, index: true, admin: { width: '20%' } },
        { name: 'courseVersion', type: 'number', defaultValue: 1, admin: { width: '20%' } },
        { name: 'startedAt', type: 'date', required: true, index: true, admin: { width: '20%', date: { pickerAppearance: 'dayAndTime' } } },
        { name: 'expiresAt', type: 'date', admin: { width: '20%', date: { pickerAppearance: 'dayAndTime' } } },
        { name: 'submittedAt', type: 'date', admin: { width: '20%', date: { pickerAppearance: 'dayAndTime' } } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'score', type: 'number', admin: { width: '20%' } },
        { name: 'correct', type: 'number', defaultValue: 0, admin: { width: '20%' } },
        { name: 'total', type: 'number', defaultValue: 0, admin: { width: '20%' } },
        { name: 'passMark', type: 'number', defaultValue: 70, admin: { width: '20%' } },
        { name: 'passed', type: 'checkbox', defaultValue: false, index: true, admin: { width: '20%' } },
      ],
    },
    { type: 'row', fields: [{ name: 'seed', type: 'text', admin: { width: '50%' } }, { name: 'showAnswers', type: 'checkbox', defaultValue: true, admin: { width: '50%' } }] },
    { name: 'paper', type: 'json' },
    { name: 'answers', type: 'json' },
  ],
  timestamps: true,
}

/** Decision 8: one row per course completion, kept whatever happens to the course afterwards; what assignments and reports read. */
export const LearningCompletions: CollectionConfig = {
  slug: 'learning-completions',
  labels: { singular: 'Completion', plural: 'Completions' },
  access: portalOwned,
  admin: { group: GROUP, defaultColumns: ['person', 'course', 'courseVersion', 'via', 'score', 'completedAt'], description: 'A course completed: by a pass, or every module done on a course without a test. The compliance record.' },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'person', type: 'relationship', relationTo: 'learning-people', required: true, index: true, admin: { width: '34%' } },
        { name: 'course', type: 'relationship', relationTo: 'learning-courses', required: true, index: true, admin: { width: '33%' } },
        { name: 'courseVersion', type: 'number', defaultValue: 1, admin: { width: '33%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'completedAt', type: 'date', required: true, index: true, admin: { width: '25%', date: { pickerAppearance: 'dayAndTime' } } },
        { name: 'via', type: 'select', options: [{ label: 'Test passed', value: 'test' }, { label: 'Modules done', value: 'modules' }], required: true, admin: { width: '25%' } },
        { name: 'attempt', type: 'relationship', relationTo: 'learning-attempts', admin: { width: '25%' } },
        { name: 'score', type: 'number', admin: { width: '25%' } },
      ],
    },
  ],
  timestamps: true,
}

/** Decision 3: a course assigned to everyone, departments or named people, due on a date or within N days, maybe recurring. */
export const LearningAssignments: CollectionConfig = {
  slug: 'learning-assignments',
  labels: { singular: 'Assignment', plural: 'Assignments' },
  access: portalOwned,
  admin: { group: GROUP, useAsTitle: 'courseTitle', defaultColumns: ['courseTitle', 'audience', 'dueMode', 'dueDate', 'dueDays', 'status', 'createdAt'], description: 'Made, closed and reopened on the learning desk (Assignments).' },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'course', type: 'relationship', relationTo: 'learning-courses', required: true, index: true, admin: { width: '40%' } },
        { name: 'courseTitle', type: 'text', admin: { width: '40%' } },
        { name: 'status', type: 'select', options: [{ label: 'Active', value: 'active' }, { label: 'Closed', value: 'closed' }], defaultValue: 'active', required: true, index: true, admin: { width: '20%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'audience', type: 'select', options: [{ label: 'Everyone', value: 'everyone' }, { label: 'Departments', value: 'departments' }, { label: 'Named people', value: 'people' }], required: true, admin: { width: '25%' } },
        { name: 'departments', type: 'text', hasMany: true, admin: { width: '75%' } },
      ],
    },
    { name: 'people', type: 'relationship', relationTo: 'learning-people', hasMany: true },
    {
      type: 'row',
      fields: [
        { name: 'dueMode', type: 'select', options: [{ label: 'By a date', value: 'date' }, { label: 'Within days', value: 'days' }], defaultValue: 'days', required: true, admin: { width: '20%' } },
        { name: 'dueDate', type: 'date', admin: { width: '20%' } },
        { name: 'dueDays', type: 'number', min: 1, max: 365, defaultValue: 30, admin: { width: '20%' } },
        { name: 'recurMonths', type: 'number', min: 1, max: 60, admin: { width: '20%', description: 'Repeat every N months; blank: once.' } },
        { name: 'minVersion', type: 'number', min: 1, admin: { width: '20%', description: 'Count completions from this version.' } },
      ],
    },
    { name: 'note', type: 'textarea' },
    {
      type: 'row',
      fields: [
        { name: 'createdBy', type: 'text', admin: { width: '50%' } },
        { name: 'closedAt', type: 'date', admin: { width: '50%' } },
      ],
    },
  ],
  timestamps: true,
}

export const LEARNING_CERT_DIR = path.resolve(process.cwd(), process.env.LEARNING_CERTIFICATE_DIR || 'uploads/learning-certificates')

/** Decision 4: a certificate on a certifying course. */
export const LearningCertificates: CollectionConfig = {
  slug: 'learning-certificates',
  labels: { singular: 'Employee certificate', plural: 'Employee certificates' },
  access: portalOwned,
  admin: { group: GROUP, useAsTitle: 'number', defaultColumns: ['number', 'personName', 'courseTitle', 'status', 'issuedAt', 'expiresAt'], description: 'Issued by the portal on a pass of a certifying course; revoked on the learning desk.' },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'number', type: 'text', required: true, unique: true, index: true, admin: { width: '25%' } },
        { name: 'status', type: 'select', options: [{ label: 'Valid', value: 'valid' }, { label: 'Expired', value: 'expired' }, { label: 'Revoked', value: 'revoked' }, { label: 'Superseded', value: 'superseded' }], defaultValue: 'valid', required: true, index: true, admin: { width: '25%' } },
        { name: 'person', type: 'relationship', relationTo: 'learning-people', required: true, index: true, admin: { width: '25%' } },
        { name: 'course', type: 'relationship', relationTo: 'learning-courses', required: true, index: true, admin: { width: '25%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'personName', type: 'text', admin: { width: '25%' } },
        { name: 'personEmail', type: 'text', admin: { width: '25%' } },
        { name: 'department', type: 'text', admin: { width: '25%' } },
        { name: 'courseTitle', type: 'text', admin: { width: '25%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'courseVersion', type: 'number', admin: { width: '20%' } },
        { name: 'trackName', type: 'text', admin: { width: '20%' } },
        { name: 'attempt', type: 'relationship', relationTo: 'learning-attempts', admin: { width: '20%' } },
        { name: 'score', type: 'number', admin: { width: '20%' } },
        { name: 'band', type: 'text', admin: { width: '20%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'issuedAt', type: 'date', index: true, admin: { width: '50%', date: { pickerAppearance: 'dayAndTime' } } },
        { name: 'expiresAt', type: 'date', index: true, admin: { width: '50%', description: 'Blank: never expires.', date: { pickerAppearance: 'dayAndTime' } } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'revokedAt', type: 'date', admin: { width: '25%' } },
        { name: 'revokedBy', type: 'text', admin: { width: '25%' } },
        { name: 'revokedReason', type: 'text', admin: { width: '50%' } },
      ],
    },
    { name: 'supersededBy', type: 'text' },
    { name: 'reminded', type: 'json' },
    { name: 'file', type: 'upload', relationTo: 'learning-certificate-files' },
  ],
  timestamps: true,
}

export const LearningCertificateFiles: CollectionConfig = {
  slug: 'learning-certificate-files',
  labels: { singular: 'Employee certificate file', plural: 'Employee certificate files' },
  access: { create: roleAccess('admin'), delete: roleAccess('admin'), read: roleAccess('admin'), update: roleAccess('admin') },
  admin: { group: GROUP, defaultColumns: ['filename', 'number', 'filesize', 'createdAt'], description: 'The certificate PDFs as issued; served only through the learning portal.' },
  fields: [{ name: 'number', type: 'text', index: true, admin: { readOnly: true } }],
  hooks: { beforeValidate: [maxUpload(5 * MB)] },
  upload: { staticDir: LEARNING_CERT_DIR, mimeTypes: ['application/pdf'], disableLocalStorage: false, crop: false, focalPoint: false },
  timestamps: true,
}

/** The bell and the mail record. `key` makes a sweep notice once-only (assigned · due soon · overdue, per cycle). */
export const LearningNotifications: CollectionConfig = {
  slug: 'learning-notifications',
  labels: { singular: 'Learning notification', plural: 'Learning notifications' },
  access: { create: () => false, delete: roleAccess('admin'), read: roleAccess('admin'), update: () => false },
  admin: { useAsTitle: 'subject', defaultColumns: ['createdAt', 'audience', 'personEmail', 'event', 'subject', 'readAt', 'emailedAt'], group: GROUP },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'audience', type: 'select', options: [{ label: 'Person', value: 'person' }, { label: 'L&D role', value: 'staff' }], required: true, index: true, admin: { width: '25%' } },
        { name: 'personEmail', type: 'text', index: true, admin: { width: '35%' } },
        { name: 'staffRole', type: 'select', options: [{ label: 'Learning admin', value: 'learningAdmin' }, { label: 'Learning reporter', value: 'learningReporter' }], index: true, admin: { width: '20%' } },
        { name: 'event', type: 'text', required: true, index: true, admin: { width: '20%' } },
      ],
    },
    { type: 'row', fields: [{ name: 'key', type: 'text', index: true, admin: { width: '50%' } }, { name: 'href', type: 'text', admin: { width: '50%' } }] },
    { name: 'subject', type: 'text', required: true },
    { name: 'body', type: 'textarea' },
    {
      type: 'row',
      fields: [
        { name: 'readAt', type: 'date', index: true, admin: { width: '25%' } },
        { name: 'emailedAt', type: 'date', admin: { width: '25%' } },
        { name: 'emailTo', type: 'text', admin: { width: '25%' } },
        { name: 'emailError', type: 'text', admin: { width: '25%' } },
      ],
    },
  ],
  timestamps: true,
}

/** The trail: who did what to which record (imports, edits, assignments, completions, certificates). */
export const LearningAudit: CollectionConfig = {
  slug: 'learning-audit',
  labels: { singular: 'Learning audit row', plural: 'Learning audit' },
  access: { create: () => false, delete: () => false, read: roleAccess('admin'), update: () => false },
  admin: { group: GROUP, defaultColumns: ['createdAt', 'actorEmail', 'action', 'objectLabel', 'to'] },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'actorEmail', type: 'text', index: true, admin: { width: '34%' } },
        { name: 'actorName', type: 'text', admin: { width: '33%' } },
        { name: 'action', type: 'text', required: true, index: true, admin: { width: '33%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'object', type: 'text', required: true, index: true, admin: { width: '25%' } },
        { name: 'objectId', type: 'text', required: true, index: true, admin: { width: '25%' } },
        { name: 'objectLabel', type: 'text', admin: { width: '50%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'personEmail', type: 'text', index: true, admin: { width: '34%', description: 'The person the row is about, for their record.' } },
        { name: 'from', type: 'text', admin: { width: '33%' } },
        { name: 'to', type: 'text', admin: { width: '33%' } },
      ],
    },
    { name: 'comment', type: 'textarea' },
  ],
  timestamps: true,
}
