import { describe, expect, it } from 'vitest'

import { bearer, chatFacts, chatNoteSubject, checkTokenInfo, groupFor, parseWebhook, readAgentPass, routeChat, sessionVariables, signAgentPass, signHint, ticketsIn, transcriptNote, transcriptVisibleOnCase, verifyHint, webhookSecretMatches } from '@/lib/support/livechat-model'

/* Live chat (docs/support-portal/14-live-chat.md) without LiveChat or a tenant. The chat and customer shapes follow the v3.6
   data structures (platform.text.com/docs/messaging/agent-chat-api/v3.6/data-structures) as read on 2026-12-02. */

const SECRET = 'a-test-secret-of-some-length'
const NOW = Date.parse('2026-12-02T10:00:00Z')

const CHAT = {
  id: 'PJ0MRSHTDG',
  users: [
    { id: 'cust-1', type: 'customer', present: false, created_at: '2026-12-02T09:00:00.000000Z' },
    { id: 'agent@k7computing.com', type: 'agent', name: 'John', email: 'agent@k7computing.com', present: true },
    { id: 'idle@k7computing.com', type: 'agent', name: 'Idle', email: 'idle@k7computing.com', present: true },
  ],
  thread: {
    id: 'K600PKZON8',
    created_at: '2026-12-02T09:00:01.000000Z',
    active: false,
    access: { group_ids: [3] },
    tags: ['Technical Chat'],
    events: [
      {
        id: 'e1',
        type: 'filled_form',
        form_type: 'prechat',
        author_id: 'cust-1',
        created_at: '2026-12-02T09:00:01.000000Z',
        fields: [
          { type: 'name', id: '1', label: 'Name:', answer: 'Asha Rao' },
          { type: 'email', id: '2', label: 'E-mail:', answer: 'Asha@Example.com' },
          { type: 'question', id: '3', label: 'Phone#', answer: '98400 12345' },
          { type: 'group_chooser', id: '4', label: 'Choose a department:', answer: { id: '0', group_id: 3, label: 'Technical Support' } },
        ],
      },
      { id: 'e2', type: 'message', author_id: 'cust-1', created_at: '2026-12-02T09:01:00.000000Z', text: 'My scan stops at 40%, see case cs-01225-h8w2', visibility: 'all' },
      { id: 'e3', type: 'system_message', created_at: '2026-12-02T09:01:05.000000Z', system_message_type: 'routing.assigned', text: 'John joined' },
      { id: 'e4', type: 'message', author_id: 'agent@k7computing.com', created_at: '2026-12-02T09:02:00.000000Z', text: 'Please send the log.', visibility: 'all' },
      { id: 'e5', type: 'message', author_id: 'agent@k7computing.com', created_at: '2026-12-02T09:02:30.000000Z', text: 'Known issue, check build', visibility: 'agents' },
      { id: 'e6', type: 'file', author_id: 'cust-1', created_at: '2026-12-02T09:05:00.000000Z', name: 'scan.log', url: 'https://cdn.files-text.com/x/scan.log', content_type: 'text/plain' },
    ],
  },
  properties: {},
  access: { group_ids: [3] },
}

const CUSTOMER = { id: 'cust-1', type: 'customer', name: 'Asha Rao', email: 'asha@example.com', session_fields: [{ k7_contact: 'c-1' }, { k7_case: 'CS-01225-H8W2' }] }

describe('the customer hint', () => {
  it('signs what the portal knows and verifies it back', () => {
    const vars = signHint({ contactId: 'c-1', accountId: 'a-1', ticket: 'cs-01225-h8w2' }, SECRET, NOW)
    expect(vars.k7_case).toBe('CS-01225-H8W2')
    expect(verifyHint(vars, SECRET, NOW + 60_000)).toEqual({ ok: true, contactId: 'c-1', accountId: 'a-1', ticket: 'CS-01225-H8W2' })
  })
  it('refuses a changed field, a wrong secret, an expired hint and a missing one', () => {
    const vars = signHint({ contactId: 'c-1', ticket: 'CS-01225-H8W2' }, SECRET, NOW)
    expect(verifyHint({ ...vars, k7_case: 'CS-01224-S2H6' }, SECRET, NOW)).toEqual({ ok: false, reason: 'bad-signature' })
    expect(verifyHint({ ...vars, k7_contact: 'c-2' }, SECRET, NOW)).toEqual({ ok: false, reason: 'bad-signature' })
    expect(verifyHint(vars, 'another-secret-entirely', NOW)).toEqual({ ok: false, reason: 'bad-signature' })
    expect(verifyHint(vars, SECRET, NOW + 13 * 3600_000)).toEqual({ ok: false, reason: 'expired' })
    expect(verifyHint({ k7_contact: 'c-1' }, SECRET, NOW)).toEqual({ ok: false, reason: 'missing' })
    expect(verifyHint({}, SECRET, NOW)).toEqual({ ok: false, reason: 'missing' })
  })
  it('reads session variables in either shape', () => {
    expect(sessionVariables([{ a: '1' }, { b: 2 }])).toEqual({ a: '1', b: '2' })
    expect(sessionVariables({ a: '1' })).toEqual({ a: '1' })
    expect(sessionVariables(null)).toEqual({})
  })
})

describe('the webhook', () => {
  it('reads chat_deactivated and incoming_chat envelopes', () => {
    expect(parseWebhook({ webhook_id: 'w', secret_key: 'k', action: 'chat_deactivated', organization_id: 'o', payload: { chat_id: 'C', thread_id: 'T', user_id: 'u' } })).toEqual({ action: 'chat_deactivated', secretKey: 'k', organizationId: 'o', chatId: 'C', threadId: 'T' })
    expect(parseWebhook({ secret_key: 'k', action: 'incoming_chat', payload: { chat: { id: 'C', thread: { id: 'T' } } } })).toMatchObject({ chatId: 'C', threadId: 'T' })
    expect(parseWebhook({ action: 'chat_deactivated' })).toBeNull()
    expect(parseWebhook('nope')).toBeNull()
  })
  it('compares the secret in full and refuses a short one', () => {
    expect(webhookSecretMatches('0123456789abcdef', '0123456789abcdef')).toBe(true)
    expect(webhookSecretMatches('0123456789abcdeX', '0123456789abcdef')).toBe(false)
    expect(webhookSecretMatches('short', 'short')).toBe(false)
    expect(webhookSecretMatches('x', undefined)).toBe(false)
  })
})

describe('the chat', () => {
  const f = chatFacts(CHAT, CUSTOMER)
  it('keeps who, where and the pre-chat answers', () => {
    expect(f).toMatchObject({ chatId: 'PJ0MRSHTDG', threadId: 'K600PKZON8', groupIds: [3], messages: 3, agents: ['John'], tags: ['Technical Chat'] })
    expect(f.customer).toEqual({ id: 'cust-1', name: 'Asha Rao', email: 'asha@example.com', phone: '98400 12345' })
    expect(f.prechat).toEqual([
      { label: 'Name', answer: 'Asha Rao' },
      { label: 'E-mail', answer: 'Asha@Example.com' },
      { label: 'Phone#', answer: '98400 12345' },
      { label: 'Choose a department', answer: 'Technical Support' },
    ])
    expect(f.vars).toEqual({ k7_contact: 'c-1', k7_case: 'CS-01225-H8W2' })
    expect(f.startedAt).toBe('2026-12-02T09:00:01.000000Z')
    expect(f.endedAt).toBe('2026-12-02T09:05:00.000000Z')
  })
  it('writes the transcript without system lines, and keeps the agents-only notes out of it', () => {
    expect(f.transcript.split('\n')).toEqual([
      '[09:01] Asha Rao: My scan stops at 40%, see case cs-01225-h8w2',
      '[09:02] John: Please send the log.',
      '[09:05] Asha Rao sent a file: scan.log (https://cdn.files-text.com/x/scan.log)',
    ])
    expect(f.agentNotes).toBe('[09:02] John: Known issue, check build')
    const note = transcriptNote(f)
    expect(note).toContain('Chat PJ0MRSHTDG on 2026-12-02 (times in UTC) with John.')
    expect(note).toContain('Phone#: 98400 12345')
    expect(note).not.toContain('Known issue')
    expect(chatNoteSubject('K600PKZON8', f.startedAt)).toBe('Chat with K7 Support · 2026-12-02 · K600PKZON8')
  })
  it('finds case numbers in the conversation, once each, in capitals', () => {
    expect(f.tickets).toEqual(['CS-01225-H8W2'])
    expect(ticketsIn('CS-388750-Y3C1 and cs-388750-y3c1, not CS-12-AB')).toEqual(['CS-388750-Y3C1'])
  })
  it('takes the email from the pre-chat form when the customer record has none', () => {
    expect(chatFacts(CHAT, null).customer.email).toBe('asha@example.com')
    expect(chatFacts({}, null)).toMatchObject({ chatId: '', groupIds: [], messages: 0, transcript: '' })
  })
})

describe('routing (D-L1, D-L2)', () => {
  const f = chatFacts(CHAT, CUSTOMER)
  const support = [3, 25]
  it('puts a verified case chat onto its case', () => {
    const hint = verifyHint(signHint({ contactId: 'c-1', accountId: null, ticket: 'CS-01225-H8W2' }, SECRET, NOW), SECRET, NOW)
    expect(routeChat(f, support, hint)).toEqual({ kind: 'attach', ticket: 'CS-01225-H8W2', contactId: 'c-1', accountId: null })
  })
  it('sends anything unverified to the inbox, with the case it mentions as a suggestion only', () => {
    expect(routeChat(f, support, { ok: false, reason: 'missing' })).toEqual({ kind: 'inbox', contactId: null, accountId: null, verified: false, suggested: 'CS-01225-H8W2' })
    const noCase = verifyHint(signHint({ contactId: 'c-1' }, SECRET, NOW), SECRET, NOW)
    expect(routeChat(f, support, noCase)).toMatchObject({ kind: 'inbox', contactId: 'c-1', verified: true })
  })
  it("follows the agent's link from the sidebar before the customer's hint", () => {
    const hint = verifyHint(signHint({ contactId: 'c-1', accountId: 'a-1', ticket: 'CS-01225-H8W2' }, SECRET, NOW), SECRET, NOW)
    const link = { caseId: 'case-9', ticket: 'CS-01300-ABCD' }
    expect(routeChat(f, support, hint, link)).toEqual({ kind: 'linked', caseId: 'case-9', ticket: 'CS-01300-ABCD', contactId: 'c-1', accountId: 'a-1' })
    expect(routeChat(f, support, { ok: false, reason: 'missing' }, link)).toMatchObject({ kind: 'linked', contactId: null })
    // A link does not rescue an empty chat or one outside support.
    expect(routeChat({ ...f, messages: 0 }, support, hint, link)).toMatchObject({ kind: 'ignore' })
    expect(routeChat({ ...f, groupIds: [29] }, support, hint, link)).toMatchObject({ kind: 'ignore' })
  })
  it('leaves other groups and empty chats alone', () => {
    expect(routeChat({ ...f, groupIds: [29] }, support, { ok: false, reason: 'missing' })).toMatchObject({ kind: 'ignore' })
    expect(routeChat({ ...f, messages: 0 }, support, { ok: false, reason: 'missing' })).toMatchObject({ kind: 'ignore', reason: 'no messages' })
  })
  it("leaves alone a chat where only the account's greeting spoke", () => {
    expect(f.customerMessages).toBeGreaterThan(0)
    const greetingOnly = chatFacts(
      { ...CHAT, thread: { ...CHAT.thread, events: [{ id: 'g1', type: 'message', author_id: 'agent@k7computing.com', created_at: '2026-12-02T09:00:02.000000Z', text: 'Hello. How may I help you?', visibility: 'all' }] } },
      CUSTOMER,
    )
    expect(greetingOnly.messages).toBe(1)
    expect(greetingOnly.customerMessages).toBe(0)
    expect(routeChat(greetingOnly, support, { ok: false, reason: 'missing' })).toEqual({ kind: 'ignore', reason: 'the customer wrote nothing' })
    // Even a case the customer opened the chat from, or an agent's link, does not keep an empty chat.
    const hint = verifyHint(signHint({ contactId: 'c-1', ticket: 'CS-01225-H8W2' }, SECRET, NOW), SECRET, NOW)
    expect(routeChat(greetingOnly, support, hint, { caseId: 'case-9', ticket: 'CS-01300-ABCD' })).toMatchObject({ kind: 'ignore' })
  })
  it('shows an agent-attached transcript to the case customer only when the chat is theirs', () => {
    expect(transcriptVisibleOnCase('C-1', { customerId: 'c-1', primaryContactId: null })).toBe(true)
    expect(transcriptVisibleOnCase('c-1', { customerId: 'acct-9', primaryContactId: 'C-1' })).toBe(true)
    expect(transcriptVisibleOnCase('c-2', { customerId: 'c-1', primaryContactId: 'c-3' })).toBe(false)
    expect(transcriptVisibleOnCase(null, { customerId: 'c-1' })).toBe(false)
    expect(transcriptVisibleOnCase('', { customerId: '' })).toBe(false)
    expect(chatNoteSubject('T1', '2026-12-02T09:00:00Z', false)).toBe('Chat transcript (internal) · 2026-12-02 · T1')
  })
  it('starts enterprise customers in Enterprise Support', () => {
    expect(groupFor(100000002, { consumer: 3, enterprise: 25 })).toBe(25)
    expect(groupFor(100000000, { consumer: 3, enterprise: 25 })).toBe(3)
    expect(groupFor(null, { consumer: 3, enterprise: 25 })).toBe(3)
  })
})

describe('the agent sidebar sign-in', () => {
  const want = { clientId: 'client-1', organizationId: 'B1C45FD7-0000-0000-0000-000000000001' }
  const info = { account_id: 'acc-1', client_id: 'client-1', organization_id: 'b1c45fd7-0000-0000-0000-000000000001', expires_in: 28000, scope: 'accounts--my:ro' }
  it("takes a LiveChat token only for this portal's app and K7's organisation", () => {
    expect(checkTokenInfo(info, want)).toEqual({ ok: true, accountId: 'acc-1', expiresIn: 28000 })
    expect(checkTokenInfo({ ...info, client_id: 'someone-else' }, want)).toEqual({ ok: false, reason: 'wrong-client' })
    expect(checkTokenInfo({ ...info, organization_id: 'another-org' }, want)).toEqual({ ok: false, reason: 'wrong-organization' })
    expect(checkTokenInfo({ ...info, expires_in: 0 }, want)).toEqual({ ok: false, reason: 'expired' })
    expect(checkTokenInfo({ client_id: 'client-1' }, want)).toEqual({ ok: false, reason: 'malformed' })
    expect(checkTokenInfo(null, want)).toEqual({ ok: false, reason: 'malformed' })
    // An unconfigured portal accepts nobody.
    expect(checkTokenInfo(info, { clientId: '', organizationId: '' })).toEqual({ ok: false, reason: 'wrong-client' })
  })
  it('gives the frame a pass that reads back, and refuses a changed, foreign or expired one', () => {
    const { pass, exp } = signAgentPass({ accountId: 'acc-1', email: 'agent@k7computing.com', name: 'Agent' }, SECRET, NOW)
    expect(exp).toBe(Math.floor((NOW + 8 * 3600_000) / 1000))
    expect(readAgentPass(pass, SECRET, NOW)).toEqual({ ok: true, accountId: 'acc-1', email: 'agent@k7computing.com', name: 'Agent', exp })
    const [body, sig] = pass.split('.')
    const forged = Buffer.from(JSON.stringify({ a: 'acc-2', e: 'x@y.z', n: 'X', x: exp })).toString('base64url')
    expect(readAgentPass(`${forged}.${sig}`, SECRET, NOW)).toEqual({ ok: false, reason: 'bad-signature' })
    expect(readAgentPass(pass, 'another-secret-entirely', NOW)).toEqual({ ok: false, reason: 'bad-signature' })
    expect(readAgentPass(pass, SECRET, NOW + 9 * 3600_000)).toEqual({ ok: false, reason: 'expired' })
    expect(readAgentPass(`${body}`, SECRET, NOW)).toEqual({ ok: false, reason: 'malformed' })
    expect(readAgentPass(`${pass}.x`, SECRET, NOW)).toEqual({ ok: false, reason: 'malformed' })
    expect(readAgentPass(null, SECRET, NOW)).toEqual({ ok: false, reason: 'missing' })
    // Never longer than the LiveChat token it came from, never longer than eight hours.
    expect(signAgentPass({ accountId: 'a', email: '', name: '' }, SECRET, NOW, 60_000).exp).toBe(Math.floor((NOW + 60_000) / 1000))
    expect(signAgentPass({ accountId: 'a', email: '', name: '' }, SECRET, NOW, 48 * 3600_000).exp).toBe(exp)
  })
  it('reads the bearer header', () => {
    expect(bearer('Bearer abc.def')).toBe('abc.def')
    expect(bearer('bearer abc')).toBe('abc')
    expect(bearer('Basic abc')).toBeNull()
    expect(bearer(null)).toBeNull()
  })
})
