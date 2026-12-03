import 'server-only'
import { createHmac } from 'node:crypto'

import configPromise from '@payload-config'
import { getPayload } from 'payload'

import type { DataverseAuth } from '@/lib/dataverse'
import { fv, lookup } from '@/lib/dataverse/types'

import { agentNewCase, assignCase, casesForCustomer, createCase, getCaseByTicket, type CaseRow } from './cases'
import { careForCustomer } from './csat'
import { findContactByEmail, getContact, identityById } from './customers'
import { getSettings } from './kpi-config'
import {
  CASE_ORIGIN_CHAT,
  chatRowByThread,
  lcCall,
  liveChatConfig,
  hintSecret,
  noteOnCase,
  noteSource,
  patch,
  type ChatRow,
  type LiveChatConfig,
} from './livechat'
import { bearer, chatFacts, chatNoteSubject, checkTokenInfo, readAgentPass, signAgentPass, transcriptNote, transcriptVisibleOnCase, verifyHint, type AgentPass, type ChatFacts } from './livechat-model'
import { memo } from './memo'
import { getAgents } from './reference'
import { caseStatusLabel } from './status'
import { addNote } from './timeline'

/* The agent sidebar (piece 2; docs/support-portal/14-live-chat.md §4, 09-portal-guide.md §4h): a portal page LiveChat's agent app
   frames in the chat's Details column. The agent signs in with LiveChat; this module checks the token, gives the frame its pass,
   and answers the frame's four questions: who is this customer (the Dynamics contact, their cases, the care band), put this chat
   on a case, take that back, and open a new case from this chat.

   Every Dynamics read and write is the service identity (the probe on UAT, like the customer door): most chat agents are not
   Dynamics users (14-live-chat.md §4, *Whose name is on the CRM write*). A case opened here is assigned to the agent's Dynamics user
   when one has the agent's email; the transcript note names the LiveChat agent.

   The chat is never written while it runs. Putting it on a case records the choice on the thread's `support-chats` row (`open`);
   when the chat ends the webhook turns the row pending and the transcript goes onto that case, once and complete. */

const SERVICE: DataverseAuth = { kind: 'service' }
const db = () => getPayload({ config: configPromise })

export type SidebarConfig = LiveChatConfig & { secret: string }

/** On when live chat is configured with the app's client id and K7's organisation id, and there is a key for the pass. */
export const sidebarConfig = (): SidebarConfig | null => {
  const cfg = liveChatConfig()
  const secret = passSecret()
  if (!cfg || !cfg.clientId || !cfg.orgId || !secret) return null
  return { ...cfg, secret }
}

const passSecret = (env: NodeJS.ProcessEnv = process.env): string => (env.AUTH_SECRET ? createHmac('sha256', env.AUTH_SECRET).update('k7-livechat-sidebar').digest('base64url') : '')

export class SidebarError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}

/* ---------- Sign-in ---------- */

const accounts = async <T>(cfg: SidebarConfig, path: string, token: string): Promise<T> => {
  const res = await fetch(`${cfg.accountsUrl}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000), cache: 'no-store' })
  if (res.status === 401 || res.status === 403) throw new SidebarError('LiveChat did not accept the sign-in. Sign in again.', 401)
  if (!res.ok) throw new SidebarError(`LiveChat's accounts service answered ${res.status}.`, 502)
  return (await res.json()) as T
}

/** Checks a LiveChat access token (`/v2/info`: this app, K7's organisation) and who it belongs to (`/v2/accounts/me`), and gives
    the frame a pass that lasts no longer than the token. */
export const startSession = async (accessToken: string): Promise<{ pass: string; exp: number; name: string; email: string }> => {
  const cfg = sidebarConfig()
  if (!cfg) throw new SidebarError('The LiveChat sidebar is not configured.', 404)
  if (!accessToken || accessToken.length > 4096) throw new SidebarError('No LiveChat token.', 401)
  const check = checkTokenInfo(await accounts(cfg, '/v2/info', accessToken), { clientId: cfg.clientId, organizationId: cfg.orgId })
  if (!check.ok) throw new SidebarError(check.reason === 'wrong-organization' ? 'This LiveChat account is not K7’s.' : 'LiveChat did not accept the sign-in. Sign in again.', 401)
  const me = await accounts<{ account_id?: string; email?: string; name?: string }>(cfg, '/v2/accounts/me', accessToken)
  if (me.account_id && me.account_id !== check.accountId) throw new SidebarError('LiveChat answered for another account.', 401)
  const who = { accountId: check.accountId, email: String(me.email ?? '').toLowerCase(), name: String(me.name ?? '') }
  const { pass, exp } = signAgentPass(who, cfg.secret, Date.now(), check.expiresIn * 1000)
  return { pass, exp, name: who.name, email: who.email }
}

/** The agent behind a request from the frame, or a 401. */
export const requirePass = (req: Request): AgentPass & { cfg: SidebarConfig } => {
  const cfg = sidebarConfig()
  if (!cfg) throw new SidebarError('The LiveChat sidebar is not configured.', 404)
  const p = readAgentPass(bearer(req.headers.get('authorization')), cfg.secret)
  if (!p.ok) throw new SidebarError('Sign in with LiveChat again.', 401)
  return { accountId: p.accountId, email: p.email, name: p.name, exp: p.exp, cfg }
}

/* ---------- The chat as LiveChat has it ---------- */

type LiveChat = { facts: ChatFacts; active: boolean; supportGroup: number | null }

/** One get_chat (the latest thread), kept a minute: an agent flicking between chats costs one metered call per chat a minute. */
const readChat = (cfg: SidebarConfig, chatId: string, fresh = false): Promise<LiveChat> => {
  const load = async (): Promise<LiveChat> => {
    const chat = await lcCall<Record<string, unknown>>(cfg, 'get_chat', { chat_id: chatId }).catch((e: Error) => {
      if (/HTTP 404|not_found/i.test(e.message)) throw new SidebarError('LiveChat has no such chat.', 404)
      throw new SidebarError('LiveChat did not answer for this chat. Try again in a moment.', 502)
    })
    const thread = (chat.thread ?? {}) as Record<string, unknown>
    const facts = chatFacts(chat, null)
    return { facts, active: thread.active === true, supportGroup: facts.groupIds.find((g) => cfg.supportGroups.includes(g)) ?? null }
  }
  return fresh ? load() : memo(`livechat:sidebar:${chatId}`, 60_000, load)
}

const CHAT_ID = /^[A-Z0-9]{6,20}$/

const chatIdOf = (v: unknown): string => {
  const id = String(v ?? '').trim().toUpperCase()
  if (!CHAT_ID.test(id)) throw new SidebarError('That is not a LiveChat chat id.')
  return id
}

/* ---------- Who the customer is ---------- */

export type SidebarCase = { id: string; ticket: string; title: string; status: string; open: boolean; updated: string; href: string; customerUrl: string }
export type SidebarView = {
  chat: { id: string; threadId: string; active: boolean; support: boolean; startedAt: string; mentioned: string[] }
  customer: { name: string; email: string }
  /** How the contact was found: the portal's signed hint, the chat's email, or not at all. */
  match: 'verified' | 'email' | 'none'
  /** The case the customer opened the chat from (signed hint only). */
  fromTicket: string | null
  contact: null | { id: string; name: string; email: string; mobile: string; account: string; vertical: string; portal: boolean; href: string }
  care: null | { level: string; reason: string; lastScore: number | null; lastAt: string | null }
  cases: SidebarCase[]
  totalCases: number
  /** What the portal has recorded for this thread. */
  record: null | { state: ChatRow['state']; ticket: string | null; linkedTicket: string | null; linkedBy: string | null }
  me: { name: string; email: string; dynamicsUser: string | null }
}

const portalBase = () => (process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:3000').replace(/\/$/, '')

/** The Dynamics user an agent's LiveChat email names: the same address, else the one licensed user with the same name before the
    @ (LiveChat uses @k7computing.com, Dynamics @k7support.onmicrosoft.com; 14-live-chat.md §1). */
export const dynamicsUserFor = async (email: string): Promise<{ id: string; name: string } | null> => {
  const e = email.trim().toLowerCase()
  if (!e.includes('@')) return null
  const agents = await getAgents(SERVICE).catch(() => [])
  const exact = agents.find((a) => a.email.toLowerCase() === e)
  if (exact) return { id: exact.id, name: exact.name }
  const local = e.split('@')[0]
  const same = agents.filter((a) => a.email.toLowerCase().split('@')[0] === local)
  return same.length === 1 ? { id: same[0]!.id, name: same[0]!.name } : null
}

const contactFor = async (f: ChatFacts): Promise<{ id: string; match: 'verified' | 'email' } | null> => {
  const hint = verifyHint(f.vars, hintSecret())
  if (hint.ok) return { id: hint.contactId, match: 'verified' }
  if (!f.customer.email) return null
  const c = await findContactByEmail(SERVICE, f.customer.email).catch(() => null)
  return c ? { id: c.contactId, match: 'email' } : null
}

const caseLine = (c: CaseRow): SidebarCase => ({
  id: c.incidentid,
  ticket: c.ticketnumber,
  title: String(c.title ?? ''),
  status: caseStatusLabel(c),
  open: c.statecode === 0,
  updated: c.modifiedon,
  href: `${portalBase()}/support/workspace/cases/${c.incidentid}`,
  customerUrl: `${portalBase()}/support/cases/${encodeURIComponent(c.ticketnumber)}`,
})

export const sidebarView = async (who: AgentPass & { cfg: SidebarConfig }, rawChatId: unknown): Promise<SidebarView> => {
  const chatId = chatIdOf(rawChatId)
  const lc = await readChat(who.cfg, chatId)
  const f = lc.facts
  const hint = verifyHint(f.vars, hintSecret())
  const [found, row, dyn] = await Promise.all([contactFor(f), f.threadId ? chatRowByThread(f.threadId) : Promise.resolve(null), memo(`livechat:dyn:${who.email}`, 10 * 60_000, () => dynamicsUserFor(who.email))])
  const base: SidebarView = {
    chat: { id: f.chatId || chatId, threadId: f.threadId, active: lc.active, support: lc.supportGroup !== null, startedAt: f.startedAt, mentioned: f.tickets },
    customer: { name: f.customer.name, email: f.customer.email },
    match: found?.match ?? 'none',
    fromTicket: hint.ok ? hint.ticket : null,
    contact: null,
    care: null,
    cases: [],
    totalCases: 0,
    record: row ? { state: row.state, ticket: row.ticket, linkedTicket: row.linkedTicket, linkedBy: row.linkedByName || row.linkedByEmail } : null,
    me: { name: who.name, email: who.email, dynamicsUser: dyn?.name ?? null },
  }
  // Outside the support groups the portal shows nothing about the customer (D-L2).
  if (!found || !base.chat.support) return base
  const [contact, list, settings] = await Promise.all([getContact(SERVICE, found.id), casesForCustomer(SERVICE, found.id, 25).catch(() => ({ rows: [] as CaseRow[], total: 0 })), getSettings()])
  if (!contact) return { ...base, match: 'none' }
  const care = settings.csat.enabled ? await careForCustomer(contact.contactid, settings).catch(() => null) : null
  const account = lookup(contact, 'parentcustomerid')
  // Open cases first, then the most recently closed, newest first within each.
  const cases = [...list.rows].sort((a, b) => (a.statecode === 0 ? 0 : 1) - (b.statecode === 0 ? 0 : 1) || String(b.modifiedon).localeCompare(String(a.modifiedon))).slice(0, 8)
  return {
    ...base,
    contact: {
      id: contact.contactid,
      name: String(contact.fullname ?? ''),
      email: String(contact.emailaddress1 ?? ''),
      mobile: String(contact.mobilephone ?? ''),
      account: account?.name ?? '',
      vertical: fv(contact, 'k7_verticaltype'),
      portal: Boolean(contact.adx_identity_username),
      href: `${portalBase()}/support/workspace/customers/contacts/${contact.contactid}`,
    },
    care: care && care.level !== 'none' ? { level: care.level, reason: care.reason, lastScore: care.lastScore, lastAt: care.lastAt } : null,
    cases: cases.map(caseLine),
    totalCases: list.total,
  }
}

/* ---------- Put this chat on a case ---------- */

const by = (who: AgentPass) => ({ linkedByName: who.name || who.email, linkedByEmail: who.email, linkedAt: new Date().toISOString() })

/** Puts the chat on a case. While the chat runs, that is a choice recorded for its end; on an ended chat that is still in the inbox
    (an agent reading it in Archives), the transcript goes on now, as the inbox's *Put on a case* does. */
export const linkChat = async (who: AgentPass & { cfg: SidebarConfig }, rawChatId: unknown, rawTicket: unknown): Promise<{ ticket: string; now: boolean; visible: boolean | null }> => {
  const chatId = chatIdOf(rawChatId)
  const ticket = String(rawTicket ?? '').trim().toUpperCase()
  if (!/^CS-\d{4,7}-[A-Z0-9]{4}$/.test(ticket)) throw new SidebarError('Give a case number like CS-01211-N8N4.')
  const lc = await readChat(who.cfg, chatId, true)
  const f = lc.facts
  if (!f.threadId) throw new SidebarError('LiveChat gave no thread for this chat.', 502)
  if (lc.supportGroup === null) throw new SidebarError('This chat is outside the support teams, so the portal keeps nothing of it.')
  const c = await getCaseByTicket(SERVICE, ticket)
  if (!c) throw new SidebarError(`No case ${ticket}.`)
  const row = await chatRowByThread(f.threadId)
  if (row && ['attached', 'filed'].includes(row.state)) throw new SidebarError(`This chat is already on ${row.ticket ?? 'a case'}.`)
  if (row && ['dismissed', 'ignored'].includes(row.state)) throw new SidebarError('This chat was set aside; put it on a case from the workspace inbox.')

  if (row?.state === 'inbox') {
    // Ended and waiting: attach now, with the same visibility rule as the inbox.
    const contactId = row.contactId ?? (row.customerEmail ? ((await findContactByEmail(SERVICE, row.customerEmail).catch(() => null))?.contactId ?? null) : null)
    const visible = transcriptVisibleOnCase(contactId, { customerId: (c._customerid_value as string) ?? null, primaryContactId: (c._primarycontactid_value as string) ?? null })
    const subject = chatNoteSubject(row.threadId, row.startedAt ?? '', visible)
    const noteId = (await noteOnCase(SERVICE, c.incidentid, subject)) ?? (await addNote(SERVICE, c.incidentid, { subject, text: transcriptNote(noteSource(row)) }))
    await patch(row.id, { state: 'attached', caseId: c.incidentid, ticket: c.ticketnumber, noteId, contactId, doneByName: `${who.name || who.email} (LiveChat sidebar)`, doneAt: new Date().toISOString(), ...by(who), linkedCaseId: c.incidentid, linkedTicket: c.ticketnumber })
    return { ticket: c.ticketnumber, now: true, visible }
  }

  const link = { linkedCaseId: c.incidentid, linkedTicket: c.ticketnumber, ...by(who) }
  if (row) {
    // `open` (changing the choice), or the chat just ended and the row waits for processing: either way the link is read at the end.
    await patch(row.id, link)
  } else {
    const payload = await db()
    try {
      await payload.create({ collection: 'support-chats', data: { threadId: f.threadId, chatId: f.chatId || chatId, state: lc.active ? 'open' : 'pending', attempts: 0, ...link }, overrideAccess: true })
    } catch {
      // The webhook made the row in the same moment: put the link on it.
      const again = await chatRowByThread(f.threadId)
      if (!again) throw new SidebarError('Could not record the link. Try again.', 500)
      await patch(again.id, link)
    }
  }
  return { ticket: c.ticketnumber, now: false, visible: null }
}

/** Takes the choice back while the chat runs. */
export const unlinkChat = async (who: AgentPass & { cfg: SidebarConfig }, rawChatId: unknown): Promise<void> => {
  const chatId = chatIdOf(rawChatId)
  const lc = await readChat(who.cfg, chatId, true)
  const row = lc.facts.threadId ? await chatRowByThread(lc.facts.threadId) : null
  if (!row || !row.linkedCaseId) return
  if (!['open', 'pending', 'failed'].includes(row.state)) throw new SidebarError(`The transcript is already on ${row.ticket ?? 'the case'}; remove the note on the case if it is wrong.`)
  if (row.state === 'open') {
    const payload = await db()
    await payload.delete({ collection: 'support-chats', id: row.id, overrideAccess: true })
    return
  }
  await patch(row.id, { linkedCaseId: null, linkedTicket: null, linkedByName: null, linkedByEmail: null, linkedAt: null })
}

/* ---------- A new case from this chat ---------- */

/** Opens a case for the chat's contact (origin Chat), assigns it to the agent's Dynamics user when there is one, and puts the chat on
    it: the transcript follows when the chat ends. */
export const caseFromChat = async (who: AgentPass & { cfg: SidebarConfig }, rawChatId: unknown, rawTitle: unknown): Promise<{ ticket: string; assignedTo: string | null }> => {
  const chatId = chatIdOf(rawChatId)
  const title = String(rawTitle ?? '').trim().replace(/\s+/g, ' ')
  if (title.length < 4) throw new SidebarError('Give the case a title (what the customer needs).')
  if (title.length > 200) throw new SidebarError('Keep the title under 200 characters.')
  const lc = await readChat(who.cfg, chatId, true)
  const f = lc.facts
  if (lc.supportGroup === null) throw new SidebarError('This chat is outside the support teams.')
  const row = f.threadId ? await chatRowByThread(f.threadId) : null
  if (row && ['attached', 'filed'].includes(row.state)) throw new SidebarError(`This chat is already on ${row.ticket ?? 'a case'}.`)
  const found = await contactFor(f)
  if (!found) throw new SidebarError(f.customer.email ? `No contact in Dynamics for ${f.customer.email}. Create the contact in the workspace first.` : 'The chat has no email to find the contact by.')
  const contact = await identityById(SERVICE, found.id)
  if (!contact) throw new SidebarError('The contact is not in Dynamics any more.')
  const when = f.startedAt ? new Date(f.startedAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'today'
  const description = [`Opened from a live chat (LiveChat ${f.chatId || chatId}) by ${who.name || who.email} on ${when}.`, 'The chat transcript is added to this case when the chat ends.'].join('\n')
  const created = await createCase(SERVICE, agentNewCase({ title, description, customer: { kind: 'contact', id: contact.contactId }, origin: CASE_ORIGIN_CHAT, customerEmail: contact.email || f.customer.email || undefined }))
  const dyn = await dynamicsUserFor(who.email)
  if (dyn) await assignCase(SERVICE, created.id, { kind: 'user', id: dyn.id }).catch(() => undefined)
  await linkChat(who, chatId, created.ticket)
  return { ticket: created.ticket, assignedTo: dyn?.name ?? null }
}

/* ---------- The routes' shared answer ---------- */

const NO_STORE = { 'Cache-Control': 'no-store' }

/** Runs a sidebar route: JSON in, JSON out, a SidebarError's message and status on refusal, a plain 500 otherwise. */
export const sidebarRoute = async (req: Request, fn: (body: Record<string, unknown>) => Promise<unknown>): Promise<Response> => {
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    return Response.json(await fn(body && typeof body === 'object' ? body : {}), { headers: NO_STORE })
  } catch (e) {
    if (e instanceof SidebarError) return Response.json({ error: e.message }, { status: e.status, headers: NO_STORE })
    console.error('[livechat sidebar]', (e as Error).message)
    return Response.json({ error: 'Something went wrong. Try again in a moment.' }, { status: 500, headers: NO_STORE })
  }
}
