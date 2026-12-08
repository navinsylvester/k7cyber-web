import type { CollectionConfig } from 'payload'
import path from 'path'

import { roleAccess } from '../../access/roles'
import { QUESTION_TYPES } from '../../lib/partner/training-model'
import { maxUpload, MB } from '../uploadLimit'

/* Employee learning content (docs/learning-portal/01-build-plan.md decisions 1, 7, 8): L&D writes tracks, courses, modules and
   question banks in this admin as a Payload user with the `learningEditor` role; employees read them through `/learning` only.
   A separate catalogue from the partner training (`partner-*`), so nothing internal can reach a partner. The rows the portal
   owns (people, progress, attempts, completions, assignments, certificates) are in LearningRecords.ts. */

const editor = { create: roleAccess('learningEditor'), delete: roleAccess('admin'), read: roleAccess('learningEditor'), update: roleAccess('learningEditor') }
const GROUP = 'Employee learning'
const STATUS = [
  { label: 'Draft', value: 'draft' },
  { label: 'Published', value: 'published' },
  { label: 'Retired', value: 'retired' },
]

/** Decision 7: a track names the departments it is for; empty, everyone. */
export const LearningTracks: CollectionConfig = {
  slug: 'learning-tracks',
  labels: { singular: 'Learning track', plural: 'Learning tracks' },
  access: editor,
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'key', 'departments', 'status', 'order'],
    group: GROUP,
    description: 'A track groups courses for an audience: Onboarding, Security awareness, Sales, Support engineering, Product … A published track shows to the people in the departments it names; a track that names none shows to everyone. An assignment opens a course to the people it reaches whatever the track says.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'name', type: 'text', required: true, admin: { width: '40%' } },
        { name: 'key', type: 'text', required: true, unique: true, index: true, admin: { width: '20%', description: 'onboarding, security, sales …' } },
        { name: 'status', type: 'select', options: STATUS, defaultValue: 'draft', required: true, index: true, admin: { width: '20%' } },
        { name: 'order', type: 'number', defaultValue: 100, admin: { width: '20%' } },
      ],
    },
    { name: 'departments', type: 'text', hasMany: true, admin: { description: 'The departments this track is for, as HR names them (Customer Support, Engineering …; case does not matter). Empty: everyone.' } },
    { name: 'description', type: 'textarea', admin: { description: 'One or two lines under the name.' } },
  ],
  timestamps: true,
}

export const LearningCourses: CollectionConfig = {
  slug: 'learning-courses',
  labels: { singular: 'Course', plural: 'Courses' },
  access: editor,
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'track', 'status', 'assessment', 'certifying', 'version', 'updatedAt'],
    group: GROUP,
    description: 'Modules (a video, reading, an outside link, files) and, when the assessment is a test, one test drawn from the question bank. A course without a test is complete when every module is. Bump the version when the material changes: completions keep the version they were made on, and an assignment can ask for the new one.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'title', type: 'text', required: true, admin: { width: '50%' } },
        { name: 'track', type: 'relationship', relationTo: 'learning-tracks', required: true, index: true, admin: { width: '30%' } },
        { name: 'status', type: 'select', options: STATUS, defaultValue: 'draft', required: true, index: true, admin: { width: '20%' } },
      ],
    },
    { name: 'description', type: 'textarea', admin: { description: 'What the course covers and who it is for.' } },
    {
      type: 'row',
      fields: [
        { name: 'assessment', type: 'select', options: [{ label: 'A test', value: 'test' }, { label: 'No test (modules only)', value: 'none' }], defaultValue: 'test', required: true, admin: { width: '25%' } },
        { name: 'certifying', type: 'checkbox', defaultValue: false, admin: { width: '25%', description: 'Issues a certificate on a pass (or on completion without a test).' } },
        { name: 'validityMonths', type: 'number', min: 0, max: 120, admin: { width: '25%', description: 'Certificate months; blank: the setting; 0: never expires.' } },
        { name: 'order', type: 'number', defaultValue: 100, admin: { width: '25%', description: 'Within its track; lower first.' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'version', type: 'number', min: 1, defaultValue: 1, required: true, admin: { width: '25%' } },
        { name: 'publishedAt', type: 'date', admin: { width: '25%', readOnly: true } },
        { name: 'retiredAt', type: 'date', admin: { width: '25%', readOnly: true } },
        { name: 'copiedFrom', type: 'text', admin: { width: '25%', readOnly: true, description: 'Set when copied from a partner course.' } },
      ],
    },
    {
      type: 'collapsible',
      label: 'Test rules (blank: the learning settings)',
      admin: { initCollapsed: true },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'passMark', type: 'number', min: 1, max: 100, admin: { width: '25%', description: 'Pass mark in %.' } },
            { name: 'timeLimitMinutes', type: 'number', min: 1, admin: { width: '25%' } },
            { name: 'questionsPerTest', type: 'number', min: 1, admin: { width: '25%' } },
            { name: 'requiredShare', type: 'number', min: 0.1, max: 1, admin: { width: '25%', description: 'Share of each video (0.9 = 90%).' } },
          ],
        },
        { name: 'showAnswers', type: 'select', options: [{ label: 'The setting', value: 'default' }, { label: 'Show the answers', value: 'yes' }, { label: 'Score only', value: 'no' }], defaultValue: 'default' },
      ],
    },
    { name: 'modules', type: 'join', collection: 'learning-modules', on: 'course', defaultSort: 'order' },
    { name: 'questions', type: 'join', collection: 'learning-questions', on: 'course' },
  ],
  hooks: {
    beforeChange: [
      ({ data, originalDoc }) => {
        const now = new Date().toISOString()
        const was = (originalDoc as { status?: string } | undefined)?.status
        if (data.status === 'published' && was !== 'published' && !data.publishedAt) data.publishedAt = now
        if (data.status === 'retired' && was !== 'retired') data.retiredAt = now
        if (data.status !== 'retired' && was === 'retired') data.retiredAt = null
        return data
      },
    ],
  },
  timestamps: true,
}

export const LearningModules: CollectionConfig = {
  slug: 'learning-modules',
  labels: { singular: 'Module', plural: 'Modules' },
  access: editor,
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'course', 'order', 'status', 'durationSeconds', 'updatedAt'],
    group: GROUP,
    description: 'A video (Vimeo URL or id, a direct .mp4 link, or a file under Learning files) completes when watched to the required share. A module without a video (reading, an outside link such as a SharePoint or Confluence page, files) completes when the learner marks it read.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'title', type: 'text', required: true, admin: { width: '50%' } },
        { name: 'course', type: 'relationship', relationTo: 'learning-courses', required: true, index: true, admin: { width: '30%' } },
        { name: 'status', type: 'select', options: STATUS.slice(0, 2), defaultValue: 'draft', required: true, index: true, admin: { width: '20%' } },
      ],
    },
    { name: 'description', type: 'textarea' },
    {
      type: 'row',
      fields: [
        { name: 'video', type: 'text', admin: { width: '50%', description: 'Vimeo URL or id, or a direct media link. Ignored when a file is chosen. Anything else (a YouTube link, say) cannot be tracked: the module is then reading, and the learner completes it with Mark as read.' } },
        { name: 'videoFile', type: 'upload', relationTo: 'learning-files', admin: { width: '50%' } },
      ],
    },
    { name: 'link', type: 'text', admin: { description: 'An outside page the module points to (https only), opened in a new tab: a policy on SharePoint, a runbook on Confluence.' } },
    {
      type: 'row',
      fields: [
        { name: 'order', type: 'number', defaultValue: 100, admin: { width: '33%' } },
        { name: 'durationSeconds', type: 'number', min: 1, admin: { width: '33%', description: 'Blank until the player reports it.' } },
        { name: 'requiredShare', type: 'number', min: 0.1, max: 1, admin: { width: '34%', description: 'This module alone (0.9 = 90%).' } },
      ],
    },
    { name: 'reading', type: 'textarea', admin: { description: 'Shown under the video; paragraphs separated by a blank line.' } },
    { name: 'attachments', type: 'upload', relationTo: 'learning-files', hasMany: true },
  ],
  timestamps: true,
}

export const LearningQuestions: CollectionConfig = {
  slug: 'learning-questions',
  labels: { singular: 'Question', plural: 'Questions' },
  access: editor,
  admin: {
    useAsTitle: 'text',
    defaultColumns: ['text', 'course', 'type', 'active', 'topic', 'updatedAt'],
    group: GROUP,
    description: 'The bank a course’s test is drawn from. Single choice: exactly one correct option; multiple choice: one or more correct and at least one wrong; true/false: two options, one correct. Bulk import from a CSV on the learning desk.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'course', type: 'relationship', relationTo: 'learning-courses', required: true, index: true, admin: { width: '40%' } },
        { name: 'type', type: 'select', options: QUESTION_TYPES.map((t) => ({ label: t === 'single' ? 'Single choice' : t === 'multiple' ? 'Multiple choice' : 'True or false', value: t })), defaultValue: 'single', required: true, admin: { width: '25%' } },
        { name: 'active', type: 'checkbox', defaultValue: true, admin: { width: '15%' } },
        { name: 'topic', type: 'text', admin: { width: '20%' } },
      ],
    },
    { name: 'text', type: 'textarea', required: true },
    {
      name: 'options',
      type: 'array',
      minRows: 2,
      maxRows: 10,
      labels: { singular: 'Option', plural: 'Options' },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'text', type: 'text', required: true, admin: { width: '80%' } },
            { name: 'correct', type: 'checkbox', defaultValue: false, admin: { width: '20%' } },
          ],
        },
      ],
    },
    { name: 'explanation', type: 'textarea' },
    { name: 'importedAt', type: 'date', admin: { readOnly: true } },
  ],
  timestamps: true,
}

/* Uploaded videos and documents, outside public/ under uploads/learning (git-ignored), served only through
   /learning/file/[id] after the session check and the module's visibility. */
export const LEARNING_DIR = path.resolve(process.cwd(), process.env.LEARNING_UPLOAD_DIR || 'uploads/learning')
export const LEARNING_FILE_MIME = ['application/pdf', 'video/mp4', 'video/webm', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'image/png', 'image/jpeg', 'application/zip', 'text/plain']
export const LEARNING_FILE_MAX = 200 * MB

export const LearningFiles: CollectionConfig = {
  slug: 'learning-files',
  labels: { singular: 'Learning file', plural: 'Learning files' },
  access: editor,
  admin: { group: GROUP, defaultColumns: ['filename', 'mimeType', 'filesize', 'createdAt'], description: 'Videos (MP4) and documents a module uses, up to 200 MB; served only through the learning portal to the people who may take the course.' },
  fields: [{ name: 'uploadedBy', type: 'text', admin: { readOnly: true } }],
  hooks: {
    beforeValidate: [
      maxUpload(LEARNING_FILE_MAX),
      ({ data, req, operation }) => {
        if (operation === 'create' && data && !data.uploadedBy) data.uploadedBy = req.user?.email ?? ''
        return data
      },
    ],
  },
  upload: { staticDir: LEARNING_DIR, mimeTypes: LEARNING_FILE_MIME, disableLocalStorage: false, crop: false, focalPoint: false, filesRequiredOnCreate: true },
  timestamps: true,
}
