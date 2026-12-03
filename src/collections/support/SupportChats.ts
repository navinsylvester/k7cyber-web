import type { CollectionConfig } from 'payload'

import { roleAccess } from '../../access/roles'

/* Live chat (docs/support-portal/14-live-chat.md, 09-portal-guide.md §4h): one row per LiveChat thread that ended in a support
   group. LiveChat's webhook creates it as `pending`; the portal then reads the chat, and either puts the transcript on the
   customer's case (`attached`), leaves it in the workspace's chat inbox (`inbox`) until an agent attaches it to a case, files a new
   case from it (`filed`) or sets it aside (`dismissed`), or decides it is none of support's business (`ignored`). An agent who picks
   the case in the LiveChat sidebar while the chat is still running makes the row early (`open`, with the link); the webhook turns it
   `pending` when the chat ends, and the transcript goes onto the linked case. Written only by the portal; Payload admins can read it. */
export const SupportChats: CollectionConfig = {
  slug: 'support-chats',
  access: { create: () => false, delete: roleAccess('admin'), read: roleAccess('admin'), update: () => false },
  admin: { useAsTitle: 'threadId', defaultColumns: ['threadId', 'state', 'customerEmail', 'ticket', 'endedAt'], group: 'Support portal' },
  fields: [
    { type: 'row', fields: [{ name: 'threadId', type: 'text', required: true, unique: true, index: true }, { name: 'chatId', type: 'text', required: true, index: true }] },
    {
      type: 'row',
      fields: [
        {
          name: 'state',
          type: 'select',
          required: true,
          defaultValue: 'pending',
          index: true,
          options: ['open', 'pending', 'attached', 'filed', 'inbox', 'dismissed', 'ignored', 'failed'].map((v) => ({ label: v, value: v })),
        },
        { name: 'attempts', type: 'number', defaultValue: 0 },
        { name: 'groupId', type: 'number' },
      ],
    },
    { name: 'lastError', type: 'text' },
    {
      type: 'row',
      fields: [
        { name: 'customerName', type: 'text' },
        { name: 'customerEmail', type: 'text', index: true },
        { name: 'customerPhone', type: 'text' },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'contactId', type: 'text', index: true },
        { name: 'accountId', type: 'text' },
        { name: 'verified', type: 'checkbox', admin: { description: 'The chat carried a hint signed by the portal for a signed-in customer.' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'caseId', type: 'text', index: true },
        { name: 'ticket', type: 'text', index: true },
        { name: 'suggestedTicket', type: 'text' },
        { name: 'noteId', type: 'text' },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'linkedCaseId', type: 'text', admin: { description: 'The case an agent chose in the LiveChat sidebar during the chat.' } },
        { name: 'linkedTicket', type: 'text' },
        { name: 'linkedByName', type: 'text' },
        { name: 'linkedByEmail', type: 'text' },
        { name: 'linkedAt', type: 'date', admin: { date: { pickerAppearance: 'dayAndTime' } } },
      ],
    },
    { type: 'row', fields: [{ name: 'agents', type: 'text' }, { name: 'tags', type: 'text' }, { name: 'messages', type: 'number' }] },
    { name: 'transcript', type: 'textarea', admin: { description: 'What the customer saw. The case note is made from this.' } },
    { name: 'agentNotes', type: 'textarea', admin: { description: 'Messages agents wrote for agents only; never on the case.' } },
    { name: 'prechat', type: 'json', admin: { description: 'The pre-chat answers as [{ label, answer }].' } },
    {
      type: 'row',
      fields: [
        { name: 'startedAt', type: 'date', admin: { date: { pickerAppearance: 'dayAndTime' } } },
        { name: 'endedAt', type: 'date', index: true, admin: { date: { pickerAppearance: 'dayAndTime' } } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'doneById', type: 'text' },
        { name: 'doneByName', type: 'text' },
        { name: 'doneAt', type: 'date', admin: { date: { pickerAppearance: 'dayAndTime' } } },
      ],
    },
  ],
  timestamps: true,
}
