import type { CollectionConfig } from 'payload'

import { authenticated } from '../../access/authenticated'
import { adminOnly, adminOnlyField, adminOrSelf } from '../../access/roles'

export const Users: CollectionConfig = {
  slug: 'users',
  // Any editor reaches the admin panel; only an admin makes, removes or edits other users (2026-12-08: the template let any signed-in
  // editor reset anyone's password, the admin's included). An editor sees and edits their own row; roles stay admin-only.
  access: {
    admin: authenticated,
    create: adminOnly,
    delete: adminOnly,
    read: adminOrSelf,
    update: adminOrSelf,
  },
  admin: {
    defaultColumns: ['name', 'email'],
    useAsTitle: 'name',
  },
  auth: true,
  fields: [
    {
      name: 'name',
      type: 'text',
    },
    {
      name: 'roles',
      type: 'select',
      hasMany: true,
      defaultValue: ['admin'],
      required: true,
      access: { update: adminOnlyField },
      admin: { description: 'Labs editors publish posts, CVEs and threats; marketing editors own threat reports and the partner collateral and schemes; training editors own the partner training content; learning editors own the employee learning content.' },
      options: [
        { label: 'Admin', value: 'admin' },
        { label: 'Labs editor', value: 'labsEditor' },
        { label: 'Marketing editor', value: 'marketingEditor' },
        { label: 'Training editor', value: 'trainingEditor' },
        { label: 'Learning editor', value: 'learningEditor' },
      ],
    },
  ],
  timestamps: true,
}
