import type { GlobalConfig } from 'payload'

import { roleAccess } from '../../access/roles'

/* The learning portal's settings (docs/learning-portal/01-build-plan.md decisions 3, 4, 6): the L&D staff and their roles by work
   email, the department list, the test defaults, the assignment clocks, the certificate rules. Edited on the learning desk
   (/learning/desk/settings) by a Learning admin; this raw form is for Payload admins. Read through `src/lib/learning/settings.ts`. */
export const LearningSettingsGlobal: GlobalConfig = {
  slug: 'learning-settings',
  label: 'Learning settings',
  access: { read: roleAccess('admin'), update: roleAccess('admin') },
  admin: { group: 'Employee learning' },
  fields: [
    {
      name: 'staff',
      type: 'array',
      labels: { singular: 'L&D person', plural: 'L&D staff' },
      admin: { description: 'Learning admins run the desk (courses, assignments, people, certificates, reports, settings); Learning reporters read people and reports.' },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'email', type: 'text', required: true, admin: { width: '40%' } },
            { name: 'name', type: 'text', admin: { width: '30%' } },
            { name: 'roles', type: 'select', hasMany: true, options: [{ label: 'Learning admin', value: 'learningAdmin' }, { label: 'Learning reporter', value: 'learningReporter' }], admin: { width: '30%' } },
          ],
        },
      ],
    },
    { name: 'devStaffPass', type: 'checkbox', defaultValue: true, admin: { description: 'Development sign-ins hold every L&D role (never in production).' } },
    { name: 'departments', type: 'array', labels: { singular: 'Department', plural: 'Departments' }, fields: [{ name: 'name', type: 'text', required: true }] },
    {
      type: 'row',
      fields: [
        { name: 'dueSoonDays', type: 'number', min: 1, max: 60, defaultValue: 7, admin: { width: '25%' } },
        { name: 'newJoinerDays', type: 'number', min: 1, max: 180, defaultValue: 14, admin: { width: '25%' } },
        { name: 'notifyManagers', type: 'checkbox', defaultValue: true, admin: { width: '25%' } },
        { name: 'emailEnabled', type: 'checkbox', defaultValue: true, admin: { width: '25%' } },
      ],
    },
    {
      name: 'training',
      type: 'group',
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'watchShare', type: 'number', min: 0.1, max: 1, defaultValue: 0.9, admin: { width: '20%' } },
            { name: 'passMark', type: 'number', min: 1, max: 100, defaultValue: 70, admin: { width: '20%' } },
            { name: 'timeLimitMinutes', type: 'number', min: 1, defaultValue: 20, admin: { width: '20%' } },
            { name: 'questionsPerTest', type: 'number', min: 1, defaultValue: 10, admin: { width: '20%' } },
            { name: 'showAnswers', type: 'checkbox', defaultValue: true, admin: { width: '20%' } },
          ],
        },
      ],
    },
    {
      name: 'certificates',
      type: 'group',
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'validityMonths', type: 'number', min: 1, max: 120, defaultValue: 24, admin: { width: '25%' } },
            { name: 'meritFrom', type: 'number', min: 1, max: 100, defaultValue: 85, admin: { width: '25%' } },
            { name: 'distinctionFrom', type: 'number', min: 1, max: 100, defaultValue: 95, admin: { width: '25%' } },
            { name: 'issuer', type: 'text', admin: { width: '25%' } },
          ],
        },
        { name: 'reminderDays', type: 'array', fields: [{ name: 'days', type: 'number', min: 1, max: 365, required: true }] },
      ],
    },
  ],
}
