import type { CollectionConfig } from 'payload'

import { anyone } from '../access/anyone'
import { roleAccess } from '../access/roles'
import { slugField } from 'payload'

export const Categories: CollectionConfig = {
  slug: 'categories',
  // The Lab blog's categories: the admin and Labs editors.
  access: {
    create: roleAccess('labsEditor'),
    delete: roleAccess('labsEditor'),
    read: anyone,
    update: roleAccess('labsEditor'),
  },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', 'parent', 'updatedAt'],
    group: 'K7 Labs',
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    slugField({
      position: undefined,
    }),
    { name: 'description', type: 'textarea', admin: { description: 'One or two sentences shown on the category page.' } },
    { name: 'wpId', type: 'number', index: true, admin: { position: 'sidebar', readOnly: true } },
  ],
}
