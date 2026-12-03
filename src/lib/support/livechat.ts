import 'server-only'
import { createHmac } from 'node:crypto'

import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { buildQuery, guid, list, str, type DataverseAuth } from '@/lib/dataverse'

import { agentNewCase, createCase, getCase, getCaseByTicket, getCustomerCase, type CaseRow } from './cases'
import { findContactByEmail, identityById } from './customers'
import {
  chatFacts,
  chatNoteSubject,
  groupFor,
  routeChat,
  signHint,
  transcriptNote,
  transcriptVisibleOnCase,
  verifyHint,
  type FormAnswer,
  type WebhookCall,
} from './livechat-model'
import { memo } from './memo'
import type { AgentContext, CustomerContext } from './session'
import { addNote } from './timeline'

/* Live chat (docs/support-portal/14-live-chat.md, 09-portal-guide.md §4h): the server half.

   Configuration is the environment, so the development licence and the live one never mix:
     LIVECHAT_LICENSE            the licence number the widget loads (LiveChat accounts, e.g. 6189501), or
     LIVECHAT_ORGANIZATION_ID    the organisation id for accounts made as Text (the 2026 sign-ups' snippet sets
                                 `__lc.organizationId`); one of the two, or no launcher
     LIVECHAT_GROUP_CONSUMER     the group a consumer customer's chat starts in (default 3, Technical Support on 6189501)
     LIVECHAT_GROUP_ENTERPRISE   the group for enterprise customers (default 25, Enterprise Support on 6189501)
     LIVECHAT_SUPPORT_GROUPS     the groups whose chats the portal records (default both of the above)
     LIVECHAT_GROUP_SITE         the group the website's chat button starts in (the landing page footer; default the consumer
                                 group; 14-live-chat.md D-L4 is open)
     LIVECHAT_WEBHOOK_SECRET     the secret_key the webhook was registered with (at least 16 characters)
     LIVECHAT_ACCOUNT_ID, LIVECHAT_PAT   a personal access token (chats--all:ro, customers:ro) to read the ended chat
     LIVECHAT_REGION             optional X-Region header (dal, fra) when the licence is not in the default region
     LIVECHAT_API_URL            optional API base for tests against a local stand-in (default https://api.livechatinc.com)
     LIVECHAT_SIGNING_SECRET     optional; the customer hint's key, else derived from AUTH_SECRET
     LIVECHAT_CLIENT_ID          the agent sidebar's OAuth client (Sign in with LiveChat); with the organisation id below, the
                                 sidebar is on. LIVECHAT_ORGANIZATION_ID is then also required for a licence account: a token
                                 counts only for K7's own organisation.
     LIVECHAT_ACCOUNTS_URL       optional accounts service for tests (default https://accounts.livechat.com)

   LiveChat calls are metered (14-live-chat.md §2): one get_chat per ended support chat (get_customer only when the chat's
   customer lacks the email and session variables), and one get_chat per chat an agent opens with the sidebar showing, kept for a
   minute (livechat-sidebar.ts). Nothing loops. */

export const CASE_ORIGIN_CHAT = 696720000
const MAX_ATTEMPTS = 5
const TEXT_CAP = 60_000

const num = (v: string | undefined, d: number): number => {
  const n = Number(v)
  return Number.isInteger(n) && n >= 0 ? n : d
}

export type LiveChatConfig = {
  license: number
  /** For the widget: set only for a Text account (a licence account loads by licence number). */
  organizationId: string
  /** K7's LiveChat organisation, whatever the account kind: the sidebar's token check. */
  orgId: string
  clientId: string
  accountsUrl: string
  groups: { consumer: number; enterprise: number }
  siteGroup: number
  supportGroups: number[]
  webhookSecret: string
  accountId: string
  pat: string
  region: string
  apiUrl: string
}

export const liveChatConfig = (env: NodeJS.ProcessEnv = process.env): LiveChatConfig | null => {
  const license = num(env.LIVECHAT_LICENSE, 0)
  const organizationId = (env.LIVECHAT_ORGANIZATION_ID ?? '').trim()
  if (!license && !/^[0-9a-f-]{36}$/i.test(organizationId)) return null
  const groups = { consumer: num(env.LIVECHAT_GROUP_CONSUMER, 3), enterprise: num(env.LIVECHAT_GROUP_ENTERPRISE, 25) }
  const listed = (env.LIVECHAT_SUPPORT_GROUPS ?? '').split(',').map((x) => x.trim()).filter(Boolean).map(Number).filter((n) => Number.isInteger(n))
  return {
    license,
    organizationId: license ? '' : organizationId,
    orgId: /^[0-9a-f-]{36}$/i.test(organizationId) ? organizationId.toLowerCase() : '',
    clientId: (env.LIVECHAT_CLIENT_ID ?? '').trim(),
    accountsUrl: (env.LIVECHAT_ACCOUNTS_URL || 'https://accounts.livechat.com').replace(/\/$/, ''),
    groups,
    siteGroup: num(env.LIVECHAT_GROUP_SITE, groups.consumer),
    supportGroups: listed.length ? listed : [groups.consumer, groups.enterprise],
    webhookSecret: env.LIVECHAT_WEBHOOK_SECRET ?? '',
    accountId: env.LIVECHAT_ACCOUNT_ID ?? '',
    pat: env.LIVECHAT_PAT ?? '',
    region: env.LIVECHAT_REGION ?? '',
    apiUrl: (env.LIVECHAT_API_URL || 'https://api.livechatinc.com').replace(/\/$/, ''),
  }
}

/** The customer hint's key: its own secret when set, else one derived from AUTH_SECRET for this purpose only. */
export const hintSecret = (env: NodeJS.ProcessEnv = process.env): string => {
  if (env.LIVECHAT_SIGNING_SECRET && env.LIVECHAT_SIGNING_SECRET.length >= 16) return env.LIVECHAT_SIGNING_SECRET
  if (!env.AUTH_SECRET) return ''
  return createHmac('sha256', env.AUTH_SECRET).update('k7-livechat-hint').digest('base64url')
}

/* ---------- The customer's launcher (piece 1) ---------- */

export type Launcher = { license: number; organizationId: string; group: number; name: string; email: string; vars: Record<string, string>; ticket: string | null }

/** What the chat button needs for a signed-in customer, or null when live chat is not configured. The group follows the contact's
    vertical, read once per contact for ten minutes. */
export const launcherFor = async (ctx: CustomerContext, ticket: string | null = null): Promise<Launcher | null> => {
  const cfg = liveChatConfig()
  const secret = hintSecret()
  if (!cfg || !secret) return null
  const who = await memo(`livechat:who:${ctx.scope.contactId}`, 10 * 60_000, () => identityById(ctx.auth, ctx.scope.contactId)).catch(() => null)
  return {
    license: cfg.license,
    organizationId: cfg.organizationId,
    group: groupFor(who?.vertical ?? null, cfg.groups),
    name: ctx.name || who?.name || '',
    email: ctx.scope.email || who?.email || '',
    vars: signHint({ contactId: ctx.scope.contactId, accountId: ctx.scope.accountId ?? null, ticket }, secret),
    ticket,
  }
}

/** The website's chat button (the landing page footer, home.css `ss-chat`): an anonymous visitor, so no name, email or hint. The chat
    asks for them in LiveChat's pre-chat form and arrives unverified, in the workspace's chat inbox. Null when live chat is off. */
export const siteLauncher = (env: NodeJS.ProcessEnv = process.env): Launcher | null => {
  const cfg = liveChatConfig(env)
  if (!cfg) return null
  return { license: cfg.license, organizationId: cfg.organizationId, group: cfg.siteGroup, name: '', email: '', vars: {}, ticket: null }
}

/* ---------- LiveChat's Agent Chat API ---------- */

export const lcCall = async <T>(cfg: LiveChatConfig, action: string, body: Record<string, unknown>): Promise<T> => {
  if (!cfg.accountId || !cfg.pat) throw new Error('LIVECHAT_ACCOUNT_ID and LIVECHAT_PAT are not set')
  const res = await fetch(`${cfg.apiUrl}/v3.6/agent/action/${action}`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${cfg.accountId}:${cfg.pat}`).toString('base64')}`,
      'Content-Type': 'application/json',
      ...(cfg.region ? { 'X-Region': cfg.region } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) {
    // The error body names the problem (`authorization`, `not_found`, `too_many_requests`); it carries no chat content.
    const t = await res.text().catch(() => '')
    throw new Error(`LiveChat ${action}: HTTP ${res.status} ${t.slice(0, 160)}`)
  }
  return (await res.json()) as T
}

/* ---------- The record (pieces 3 and the inbox) ---------- */

const db = () => getPayload({ config: configPromise })

export type ChatState = 'open' | 'pending' | 'attached' | 'filed' | 'inbox' | 'dismissed' | 'ignored' | 'failed'
export type ChatRow = {
  id: string
  threadId: string
  chatId: string
  state: ChatState
  attempts: number
  groupId: number | null
  lastError: string | null
  customerName: string | null
  customerEmail: string | null
  customerPhone: string | null
  contactId: string | null
  accountId: string | null
  verified: boolean
  caseId: string | null
  ticket: string | null
  suggestedTicket: string | null
  noteId: string | null
  agents: string | null
  tags: string | null
  messages: number | null
  transcript: string | null
  agentNotes: string | null
  prechat: FormAnswer[] | null
  startedAt: string | null
  endedAt: string | null
  doneByName: string | null
  doneAt: string | null
  linkedCaseId: string | null
  linkedTicket: string | null
  linkedByName: string | null
  linkedByEmail: string | null
  linkedAt: string | null
}

const toRow = (d: Record<string, unknown>): ChatRow => ({
  id: String(d.id),
  threadId: String(d.threadId ?? ''),
  chatId: String(d.chatId ?? ''),
  state: (d.state as ChatState) ?? 'pending',
  attempts: Number(d.attempts ?? 0),
  groupId: typeof d.groupId === 'number' ? d.groupId : null,
  lastError: (d.lastError as string) ?? null,
  customerName: (d.customerName as string) ?? null,
  customerEmail: (d.customerEmail as string) ?? null,
  customerPhone: (d.customerPhone as string) ?? null,
  contactId: (d.contactId as string) ?? null,
  accountId: (d.accountId as string) ?? null,
  verified: Boolean(d.verified),
  caseId: (d.caseId as string) ?? null,
  ticket: (d.ticket as string) ?? null,
  suggestedTicket: (d.suggestedTicket as string) ?? null,
  noteId: (d.noteId as string) ?? null,
  agents: (d.agents as string) ?? null,
  tags: (d.tags as string) ?? null,
  messages: typeof d.messages === 'number' ? d.messages : null,
  transcript: (d.transcript as string) ?? null,
  agentNotes: (d.agentNotes as string) ?? null,
  prechat: Array.isArray(d.prechat) ? (d.prechat as FormAnswer[]) : null,
  startedAt: (d.startedAt as string) ?? null,
  endedAt: (d.endedAt as string) ?? null,
  doneByName: (d.doneByName as string) ?? null,
  doneAt: (d.doneAt as string) ?? null,
  linkedCaseId: (d.linkedCaseId as string) ?? null,
  linkedTicket: (d.linkedTicket as string) ?? null,
  linkedByName: (d.linkedByName as string) ?? null,
  linkedByEmail: (d.linkedByEmail as string) ?? null,
  linkedAt: (d.linkedAt as string) ?? null,
})

export const getChatRow = async (id: string): Promise<ChatRow | null> => {
  const payload = await db()
  const d = await payload.findByID({ collection: 'support-chats', id, depth: 0, overrideAccess: true }).catch(() => null)
  return d ? toRow(d as unknown as Record<string, unknown>) : null
}

export const chatRowByThread = async (threadId: string): Promise<ChatRow | null> => {
  const payload = await db()
  const r = await payload.find({ collection: 'support-chats', where: { threadId: { equals: threadId } }, limit: 1, depth: 0, overrideAccess: true })
  return r.docs[0] ? toRow(r.docs[0] as unknown as Record<string, unknown>) : null
}

export const patch = async (id: string, data: Record<string, unknown>): Promise<void> => {
  const payload = await db()
  await payload.update({ collection: 'support-chats', id, data, overrideAccess: true })
}

/** The webhook's half: one pending row per thread. A repeated delivery finds the row it made the first time. A row the sidebar made
    while the chat ran (`open`, with the agent's link) becomes pending now. `fresh` says whether this delivery has work to start. */
export const recordEndedChat = async (call: WebhookCall): Promise<{ id: string; created: boolean }> => {
  const payload = await db()
  const found = await payload.find({ collection: 'support-chats', where: { threadId: { equals: call.threadId } }, limit: 1, depth: 0, overrideAccess: true })
  if (found.docs[0]) {
    const id = String(found.docs[0].id)
    if (found.docs[0].state !== 'open') return { id, created: false }
    await patch(id, { state: 'pending' })
    return { id, created: true }
  }
  try {
    const d = await payload.create({ collection: 'support-chats', data: { threadId: call.threadId, chatId: call.chatId, state: 'pending', attempts: 0 }, overrideAccess: true })
    return { id: String(d.id), created: true }
  } catch (e) {
    // Two deliveries at once: the unique thread id lets one through; the other finds it.
    const again = await payload.find({ collection: 'support-chats', where: { threadId: { equals: call.threadId } }, limit: 1, depth: 0, overrideAccess: true })
    if (again.docs[0]) return { id: String(again.docs[0].id), created: false }
    throw e
  }
}

/** Whether the case already carries this thread's note (a retry after a write whose answer was lost). */
export const noteOnCase = async (auth: DataverseAuth, incidentId: string, subject: string): Promise<string | null> => {
  const p = await list<{ annotationid: string }>(auth, buildQuery('annotations', { select: ['annotationid'], filter: `_objectid_value eq ${guid(incidentId)} and subject eq ${str(subject)}`, top: 1 }), 1)
  return p.value[0]?.annotationid ?? null
}

export type ProcessOutcome = { id: string; state: ChatState; detail: string }

/** Reads the ended chat and routes it (D-L1, D-L2). Dynamics is written as `auth`: the service identity from the webhook and
    the drain. A failure leaves the row `failed` for the drain to try again, at most five times. */
export const processChat = async (id: string, auth: DataverseAuth = { kind: 'service' }): Promise<ProcessOutcome> => {
  const cfg = liveChatConfig()
  const row = await getChatRow(id)
  if (!row) return { id, state: 'failed', detail: 'no such row' }
  if (row.state !== 'pending' && row.state !== 'failed') return { id, state: row.state, detail: 'already done' }
  if (!cfg) return { id, state: row.state, detail: 'live chat is not configured' }
  try {
    const chat = await lcCall<Record<string, unknown>>(cfg, 'get_chat', { chat_id: row.chatId, thread_id: row.threadId })
    const users = Array.isArray(chat.users) ? (chat.users as Record<string, unknown>[]) : []
    const inChat = users.find((u) => u.type === 'customer')
    const customerId = String(inChat?.id ?? '')
    // On the real API (checked on the development trial 2026-12-02) the chat's customer already carries `email` and
    // `session_fields`, so get_customer is a second metered call only when they are missing; without either, the pre-chat form
    // still gives the email.
    const complete = Boolean(inChat && (inChat.email || Array.isArray(inChat.session_fields)))
    const customer = customerId && !complete ? await lcCall<Record<string, unknown>>(cfg, 'get_customer', { id: customerId }).catch(() => null) : null
    const f = chatFacts(chat, customer)
    const hint = verifyHint(f.vars, hintSecret())
    const route = routeChat(f, cfg.supportGroups, hint, row.linkedCaseId ? { caseId: row.linkedCaseId, ticket: row.linkedTicket ?? '' } : null)
    const groupId = f.groupIds.find((g) => cfg.supportGroups.includes(g)) ?? f.groupIds[0] ?? null

    if (route.kind === 'ignore') {
      // Chats outside support keep no content in the portal: the thread id and why.
      await patch(id, { state: 'ignored', groupId, lastError: route.reason, attempts: row.attempts + 1 })
      return { id, state: 'ignored', detail: route.reason }
    }

    const facts = {
      groupId,
      customerName: f.customer.name.slice(0, 200),
      customerEmail: f.customer.email.slice(0, 200),
      customerPhone: f.customer.phone.slice(0, 60),
      agents: f.agents.join(', ').slice(0, 300),
      tags: f.tags.join(', ').slice(0, 300),
      messages: f.messages,
      transcript: f.transcript.slice(0, TEXT_CAP),
      agentNotes: f.agentNotes.slice(0, TEXT_CAP),
      prechat: f.prechat,
      startedAt: f.startedAt || null,
      endedAt: f.endedAt || null,
      verified: hint.ok,
      suggestedTicket: f.tickets[0] ?? null,
      attempts: row.attempts + 1,
      lastError: null,
    }

    if (route.kind === 'linked') {
      // The agent chose the case in the sidebar. As for an attach from the inbox, the customer sees the transcript only when the
      // chat is theirs: the verified contact, else the contact the chat's email finds.
      const c = await getCase(auth, route.caseId)
      if (!c) throw new Error(`The linked case ${route.ticket} is not there any more.`)
      const contactId = route.contactId ?? (f.customer.email ? ((await findContactByEmail(auth, f.customer.email).catch(() => null))?.contactId ?? null) : null)
      const visible = transcriptVisibleOnCase(contactId, { customerId: (c._customerid_value as string) ?? null, primaryContactId: (c._primarycontactid_value as string) ?? null })
      const subject = chatNoteSubject(f.threadId || row.threadId, f.startedAt, visible)
      const noteId = (await noteOnCase(auth, c.incidentid, subject)) ?? (await addNote(auth, c.incidentid, { subject, text: transcriptNote(f) }))
      await patch(id, { ...facts, state: 'attached', contactId, accountId: route.accountId, caseId: c.incidentid, ticket: c.ticketnumber, noteId, doneByName: `${row.linkedByName || row.linkedByEmail || 'An agent'} (LiveChat sidebar)`, doneAt: new Date().toISOString() })
      return { id, state: 'attached', detail: `${c.ticketnumber} (linked${visible ? '' : ', internal'})` }
    }

    if (route.kind === 'attach') {
      // The hint names the customer and the case; the case must still be theirs and visible to them.
      const c = await getCustomerCase(auth, { contactId: route.contactId, accountId: route.accountId, email: f.customer.email }, route.ticket)
      if (c) {
        const subject = chatNoteSubject(f.threadId || row.threadId, f.startedAt)
        const noteId = (await noteOnCase(auth, c.incidentid, subject)) ?? (await addNote(auth, c.incidentid, { subject, text: transcriptNote(f) }))
        await patch(id, { ...facts, state: 'attached', contactId: route.contactId, accountId: route.accountId, caseId: c.incidentid, ticket: c.ticketnumber, noteId, doneByName: 'Portal (verified customer)', doneAt: new Date().toISOString() })
        return { id, state: 'attached', detail: c.ticketnumber }
      }
    }

    // A verified customer is their own contact (also when the case they named turned out not to be theirs); anyone else is
    // matched by the email they gave, newest active contact first, as the customer door does.
    const contact = route.contactId ? { contactId: route.contactId, accountId: route.accountId } : f.customer.email ? await findContactByEmail(auth, f.customer.email).catch(() => null) : null
    await patch(id, { ...facts, state: 'inbox', contactId: contact?.contactId ?? null, accountId: contact?.accountId ?? null })
    return { id, state: 'inbox', detail: contact ? 'contact matched' : 'no contact' }
  } catch (e) {
    const attempts = row.attempts + 1
    await patch(id, { state: 'failed', attempts, lastError: (e as Error).message.slice(0, 300) }).catch(() => undefined)
    return { id, state: 'failed', detail: (e as Error).message }
  }
}

/** The drain: rows the webhook left pending (a slow Dynamics, a restart) or that failed fewer than five times, oldest first. */
export const drainChats = async (limit = 10, auth: DataverseAuth = { kind: 'service' }): Promise<ProcessOutcome[]> => {
  const payload = await db()
  const r = await payload.find({
    collection: 'support-chats',
    where: { or: [{ state: { equals: 'pending' } }, { and: [{ state: { equals: 'failed' } }, { attempts: { less_than: MAX_ATTEMPTS } }] }] },
    sort: 'createdAt',
    limit,
    depth: 0,
    overrideAccess: true,
  })
  const out: ProcessOutcome[] = []
  for (const d of r.docs) out.push(await processChat(String(d.id), auth))
  return out
}

/* ---------- The workspace inbox (agents, as themselves) ---------- */

export type InboxPage = { rows: ChatRow[]; total: number; done: ChatRow[]; failed: number }

export const chatInbox = async (): Promise<InboxPage> => {
  const payload = await db()
  const [inbox, done, failed] = await Promise.all([
    payload.find({ collection: 'support-chats', where: { state: { equals: 'inbox' } }, sort: '-endedAt', limit: 50, depth: 0, overrideAccess: true }),
    payload.find({ collection: 'support-chats', where: { state: { in: ['attached', 'filed', 'dismissed'] } }, sort: '-updatedAt', limit: 15, depth: 0, overrideAccess: true }),
    payload.count({ collection: 'support-chats', where: { state: { equals: 'failed' } }, overrideAccess: true }),
  ])
  return { rows: inbox.docs.map((d) => toRow(d as unknown as Record<string, unknown>)), total: inbox.totalDocs, done: done.docs.map((d) => toRow(d as unknown as Record<string, unknown>)), failed: failed.totalDocs }
}

export const inboxCount = async (): Promise<number> => {
  if (!liveChatConfig()) return 0
  const payload = await db()
  return (await payload.count({ collection: 'support-chats', where: { state: { equals: 'inbox' } }, overrideAccess: true })).totalDocs
}

/** The chats recorded for a case, newest first (the case sheet's line under the timeline). */
export const chatsOfCase = async (caseId: string): Promise<ChatRow[]> => {
  const payload = await db()
  const r = await payload.find({ collection: 'support-chats', where: { caseId: { equals: caseId.toLowerCase() } }, sort: '-endedAt', limit: 20, depth: 0, overrideAccess: true })
  return r.docs.map((d) => toRow(d as unknown as Record<string, unknown>))
}

const done = (me: AgentContext) => ({ doneById: me.userId, doneByName: me.name || me.email, doneAt: new Date().toISOString() })

export const noteSource = (r: ChatRow) => ({ chatId: r.chatId, startedAt: r.startedAt ?? '', agents: (r.agents ?? '').split(',').map((a) => a.trim()).filter(Boolean), prechat: r.prechat ?? [], transcript: r.transcript ?? '' })

/** Puts an inbox chat's transcript on a case, as the agent. The customer sees it only when the chat's contact is the case's
    customer or primary contact; otherwise it is an internal note (`transcriptVisibleOnCase`). */
export const attachChat = async (me: AgentContext, id: string, ticket: string): Promise<{ case: CaseRow; visible: boolean }> => {
  const r = await getChatRow(id)
  if (!r || r.state !== 'inbox') throw new Error('This chat is no longer in the inbox.')
  const c = await getCaseByTicket(me.auth, ticket.trim().toUpperCase())
  if (!c) throw new Error(`No case ${ticket.trim().toUpperCase()}.`)
  const contactId = r.contactId ?? (r.customerEmail ? (await findContactByEmail(me.auth, r.customerEmail).catch(() => null))?.contactId : null) ?? null
  const visible = transcriptVisibleOnCase(contactId, { customerId: (c._customerid_value as string) ?? null, primaryContactId: (c._primarycontactid_value as string) ?? null })
  const subject = chatNoteSubject(r.threadId, r.startedAt ?? '', visible)
  const noteId = (await noteOnCase(me.auth, c.incidentid, subject)) ?? (await addNote(me.auth, c.incidentid, { subject, text: transcriptNote(noteSource(r)) }))
  await patch(id, { state: 'attached', caseId: c.incidentid, ticket: c.ticketnumber, noteId, contactId, ...done(me) })
  return { case: c, visible }
}

/** Files a new case from an inbox chat, as the agent: origin Chat, the contact as customer, the transcript as its description. */
export const fileChat = async (me: AgentContext, id: string, o: { title: string; contactId: string }): Promise<{ id: string; ticket: string }> => {
  const r = await getChatRow(id)
  if (!r || r.state !== 'inbox') throw new Error('This chat is no longer in the inbox.')
  const created = await createCase(me.auth, agentNewCase({ title: o.title, description: transcriptNote(noteSource(r)), customer: { kind: 'contact', id: o.contactId }, origin: CASE_ORIGIN_CHAT, customerEmail: r.customerEmail ?? undefined }))
  await patch(id, { state: 'filed', caseId: created.id, ticket: created.ticket, contactId: o.contactId, ...done(me) })
  return created
}

/** Sets an inbox chat aside: nothing for the CRM (a renewal asked in the wrong group, a test, spam). */
export const dismissChat = async (me: AgentContext, id: string): Promise<void> => {
  const r = await getChatRow(id)
  if (!r || r.state !== 'inbox') throw new Error('This chat is no longer in the inbox.')
  await patch(id, { state: 'dismissed', ...done(me) })
}

/** The contact an inbox chat points at, when the email or the hint found one: for the row's link and the file form. */
export const contactForChat = async (auth: DataverseAuth, r: ChatRow) => (r.contactId ? identityById(auth, r.contactId).catch(() => null) : r.customerEmail ? findContactByEmail(auth, r.customerEmail).catch(() => null) : null)
