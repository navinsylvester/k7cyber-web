import { createHmac, timingSafeEqual } from 'node:crypto'

/* Live chat (docs/support-portal/14-live-chat.md): the pure half, tested without LiveChat or a tenant.

   - The customer hint: what the portal tells LiveChat about a signed-in customer (contact, account, case), carried as session
     variables and signed with a server secret, so the agent side can tell a portal customer from anyone typing an email.
   - The webhook: LiveChat's `chat_deactivated` envelope.
   - The chat: the facts the portal keeps from `get_chat` and `get_customer` (who, which group, the pre-chat answers, the
     transcript) and the routing decision (D-L1, D-L2): a support chat that names a verified case goes onto that case; any other
     support chat waits in the inbox; chats outside the support groups are left alone. */

export const TICKET_RE = /\bCS-\d{4,7}-[A-Z0-9]{4}\b/gi

/** Case numbers mentioned in a text, upper-cased, first mention first, each once. */
export const ticketsIn = (text: string): string[] => [...new Set((text.match(TICKET_RE) ?? []).map((t) => t.toUpperCase()))]

/* ---------- The customer hint ---------- */

export const HINT_KEYS = ['k7_contact', 'k7_account', 'k7_case', 'k7_exp'] as const
export const HINT_SIG = 'k7_sig'
/** Twelve hours: a chat opened from a page left open overnight carries an expired hint and reads as unverified. */
export const HINT_TTL_MS = 12 * 60 * 60 * 1000

export type Hint = { contactId: string; accountId?: string | null; ticket?: string | null }
export type HintCheck = { ok: true; contactId: string; accountId: string | null; ticket: string | null } | { ok: false; reason: 'missing' | 'bad-signature' | 'expired' }

const hintPayload = (v: Record<string, string>): string => HINT_KEYS.map((k) => `${k}=${v[k] ?? ''}`).join('&')
const mac = (payload: string, secret: string): string => createHmac('sha256', secret).update(payload).digest('base64url')

/** The session variables for a signed-in customer: the hint and its signature. Nothing the customer does not already know. */
export const signHint = (h: Hint, secret: string, now = Date.now(), ttlMs = HINT_TTL_MS): Record<string, string> => {
  if (!secret) throw new Error('No signing secret for the live chat hint.')
  const v: Record<string, string> = {
    k7_contact: h.contactId,
    k7_account: h.accountId ?? '',
    k7_case: (h.ticket ?? '').toUpperCase(),
    k7_exp: String(Math.floor((now + ttlMs) / 1000)),
  }
  return { ...v, [HINT_SIG]: mac(hintPayload(v), secret) }
}

/** Whether the session variables carry a hint this server signed and that has not expired. */
export const verifyHint = (vars: Record<string, string>, secret: string, now = Date.now()): HintCheck => {
  const sig = vars[HINT_SIG]
  if (!vars.k7_contact || !sig || !secret) return { ok: false, reason: 'missing' }
  const expect = Buffer.from(mac(hintPayload(vars), secret))
  const given = Buffer.from(sig)
  if (expect.length !== given.length || !timingSafeEqual(expect, given)) return { ok: false, reason: 'bad-signature' }
  const exp = Number(vars.k7_exp)
  if (!Number.isFinite(exp) || exp * 1000 < now) return { ok: false, reason: 'expired' }
  return { ok: true, contactId: vars.k7_contact, accountId: vars.k7_account || null, ticket: vars.k7_case || null }
}

/** LiveChat keeps session variables as an array of one-key objects (`[{ "k7_case": "CS-…" }, …]`); the widget reads them as one
    object. Either shape in, one flat object of strings out. */
export const sessionVariables = (fields: unknown): Record<string, string> => {
  const out: Record<string, string> = {}
  const take = (o: unknown) => {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) if (v !== null && v !== undefined) out[k] = String(v)
  }
  if (Array.isArray(fields)) fields.forEach(take)
  else take(fields)
  return out
}

/* ---------- The webhook ---------- */

export type WebhookCall = { action: string; secretKey: string; organizationId: string; chatId: string; threadId: string }

/** The envelope LiveChat posts (`webhook_id`, `secret_key`, `action`, `organization_id`, `payload`); null when it is not one. */
export const parseWebhook = (body: unknown): WebhookCall | null => {
  if (!body || typeof body !== 'object') return null
  const b = body as Record<string, unknown>
  const p = (b.payload && typeof b.payload === 'object' ? b.payload : {}) as Record<string, unknown>
  const chat = (p.chat && typeof p.chat === 'object' ? p.chat : {}) as Record<string, unknown>
  const thread = (chat.thread && typeof chat.thread === 'object' ? chat.thread : {}) as Record<string, unknown>
  if (typeof b.action !== 'string' || typeof b.secret_key !== 'string') return null
  return {
    action: b.action,
    secretKey: b.secret_key,
    organizationId: typeof b.organization_id === 'string' ? b.organization_id : '',
    chatId: String(p.chat_id ?? chat.id ?? ''),
    threadId: String(p.thread_id ?? thread.id ?? ''),
  }
}

/** The configured secret, compared in constant time. An unset or short secret opens nothing. */
export const webhookSecretMatches = (given: string, secret: string | undefined): boolean => {
  if (!secret || secret.length < 16) return false
  const a = Buffer.from(given)
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

/* ---------- The chat ---------- */

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const s = (v: unknown): string => (typeof v === 'string' ? v : v === null || v === undefined ? '' : String(v))

export type FormAnswer = { label: string; answer: string }
export type ChatFacts = {
  chatId: string
  threadId: string
  groupIds: number[]
  startedAt: string
  /** The last event's time: the chat's end for a closed thread. */
  endedAt: string
  customer: { id: string; name: string; email: string; phone: string }
  agents: string[]
  prechat: FormAnswer[]
  vars: Record<string, string>
  messages: number
  /** Messages and files the customer sent. A greeting the account sends by itself is the agent's, so a chat the customer opened and
      left without a word counts 0 here. */
  customerMessages: number
  /** What the customer saw: messages and files, one line each. */
  transcript: string
  /** Messages agents wrote for agents only (`visibility: agents`): kept for the desk, never on the customer's case. */
  agentNotes: string
  /** Case numbers the customer or the agent typed, or the pre-chat form carried. */
  tickets: string[]
  tags: string[]
}

/** One answer of a filled form as text: plain fields carry `answer`, choices `answer.label`, checkboxes `answers[].label`. */
const answerText = (f: Obj): string => {
  if (typeof f.answer === 'string') return f.answer
  const a = obj(f.answer)
  if (a.label) return s(a.label)
  const many = arr(f.answers).map((x) => s(obj(x).label)).filter(Boolean)
  return many.join(', ')
}

const hhmm = (iso: string): string => (iso.length >= 16 ? iso.slice(11, 16) : '')

/** The facts from `get_chat` (one thread) and `get_customer`. Defensive about every field: the shapes come from the docs and are
    confirmed on the development licence (14-live-chat.md §6). */
export const chatFacts = (chatIn: unknown, customerIn: unknown = null): ChatFacts => {
  const chat = obj(chatIn)
  const thread = obj(chat.thread)
  const users = arr(chat.users).map(obj)
  const customerUser = users.find((u) => u.type === 'customer') ?? {}
  const customerRec = { ...customerUser, ...obj(customerIn) }
  const names = new Map<string, string>()
  for (const u of users) names.set(s(u.id), s(u.name) || (u.type === 'customer' ? 'Customer' : 'Agent'))
  const customerName = s(customerRec.name)
  if (customerName) names.set(s(customerRec.id), customerName)

  const events = arr(thread.events).map(obj)
  const prechat: FormAnswer[] = []
  const lines: string[] = []
  const internal: string[] = []
  let messages = 0
  let customerMessages = 0
  const customerIds = new Set([s(customerRec.id), ...users.filter((u) => u.type === 'customer').map((u) => s(u.id))].filter(Boolean))
  for (const e of events) {
    const type = s(e.type)
    if (type === 'filled_form') {
      const answers = arr(e.fields).map(obj).map((f) => ({ label: s(f.label).replace(/:\s*$/, '').trim(), answer: answerText(f).trim() })).filter((f) => f.label && f.answer)
      if (!e.form_type || e.form_type === 'prechat') prechat.push(...answers)
      continue
    }
    const who = names.get(s(e.author_id)) ?? (s(e.author_id) ? 'Agent' : 'System')
    if (type === 'message' && s(e.text).trim()) {
      messages++
      if (customerIds.has(s(e.author_id))) customerMessages++
      if (e.visibility === 'agents') internal.push(`[${hhmm(s(e.created_at))}] ${who}: ${s(e.text).trim()}`)
      else lines.push(`[${hhmm(s(e.created_at))}] ${who}: ${s(e.text).trim()}`)
    } else if (type === 'file') {
      if (customerIds.has(s(e.author_id))) customerMessages++
      lines.push(`[${hhmm(s(e.created_at))}] ${who} sent a file: ${s(e.name) || 'file'}${e.url ? ` (${s(e.url)})` : ''}`)
    }
  }
  const agents = [...new Set(users.filter((u) => u.type === 'agent' && events.some((e) => s(e.author_id) === s(u.id))).map((u) => s(u.name) || s(u.email)).filter(Boolean))]
  const access = obj(thread.access).group_ids ? obj(thread.access) : obj(chat.access)
  const groupIds = arr(access.group_ids).map(Number).filter((n) => Number.isFinite(n))
  const vars = sessionVariables(customerRec.session_fields)
  const email = s(customerRec.email) || prechat.find((f) => /e-?mail/i.test(f.label))?.answer || ''
  const phone = s(customerRec.phone_number) || prechat.find((f) => /phone|mobile/i.test(f.label))?.answer || ''
  const allText = [lines.join('\n'), internal.join('\n'), prechat.map((f) => f.answer).join(' '), vars.k7_case ?? ''].join('\n')
  const times = events.map((e) => s(e.created_at)).filter(Boolean).sort()
  return {
    chatId: s(chat.id),
    threadId: s(thread.id),
    groupIds,
    startedAt: s(thread.created_at) || times[0] || '',
    endedAt: times[times.length - 1] || s(thread.created_at),
    customer: { id: s(customerRec.id), name: customerName, email: email.trim().toLowerCase(), phone: phone.trim() },
    agents,
    prechat,
    vars,
    messages,
    customerMessages,
    transcript: lines.join('\n'),
    agentNotes: internal.join('\n'),
    tickets: ticketsIn(allText),
    tags: arr(thread.tags).map(s).filter(Boolean),
  }
}

export type NoteSource = Pick<ChatFacts, 'chatId' | 'startedAt' | 'agents' | 'prechat' | 'transcript'>

/** The text written on a case, which the customer sees: the pre-chat answers, then the conversation, never the agents' own notes.
    Plain text; `toNoteHtml` makes the paragraphs. */
export const transcriptNote = (f: NoteSource): string => {
  const head = [`Chat ${f.chatId} on ${f.startedAt.slice(0, 10)} (times in UTC)${f.agents.length ? ` with ${f.agents.join(', ')}` : ''}.`]
  if (f.prechat.length) head.push(f.prechat.map((a) => `${a.label}: ${a.answer}`).join('\n'))
  return [...head, f.transcript || '(no messages)'].join('\n\n')
}

/** The case note's subject: customer-visible (timeline.ts `NOTE_CHAT_PREFIX`), one per thread so a retry never writes it twice. */
export const NOTE_CHAT = 'Chat with K7 Support'
/** The same transcript kept for the desk only, when the chat's person is not the case's customer. */
export const NOTE_CHAT_INTERNAL = 'Chat transcript (internal)'
export const chatNoteSubject = (threadId: string, startedAt: string, visible = true): string => `${visible ? NOTE_CHAT : NOTE_CHAT_INTERNAL} · ${startedAt.slice(0, 10)} · ${threadId}`

/** Whether a transcript an agent puts on a case may be shown to that case's customer: only when the chat's contact is the case's
    customer or its primary contact. A mistyped case number must never show one customer another person's chat, name and email. */
export const transcriptVisibleOnCase = (chatContactId: string | null | undefined, c: { customerId?: string | null; primaryContactId?: string | null }): boolean => {
  const id = (chatContactId ?? '').toLowerCase()
  if (!id) return false
  return [c.customerId, c.primaryContactId].some((x) => (x ?? '').toLowerCase() === id)
}

/* ---------- Routing (D-L1, D-L2) ---------- */

export type ChatRoute =
  | { kind: 'ignore'; reason: string }
  /** An agent chose the case in the LiveChat sidebar while the chat ran: the transcript goes onto it, whatever the hint says. */
  | { kind: 'linked'; caseId: string; ticket: string; contactId: string | null; accountId: string | null }
  /** A verified portal customer chatting about one of their cases: the transcript goes onto it. */
  | { kind: 'attach'; ticket: string; contactId: string; accountId: string | null }
  /** Everything else in the support groups: the inbox, with what is known to help the agent. */
  | { kind: 'inbox'; contactId: string | null; accountId: string | null; verified: boolean; suggested: string | null }

export type ChatLink = { caseId: string; ticket: string }

/** Where an ended chat goes. An agent's link (made in the sidebar during the chat) wins over the customer's hint: the agent has read
    the conversation, the hint only says which page the chat was opened from. A chat with no messages stays out either way. */
export const routeChat = (f: ChatFacts, supportGroups: number[], hint: HintCheck, link: ChatLink | null = null): ChatRoute => {
  if (!f.groupIds.some((g) => supportGroups.includes(g))) return { kind: 'ignore', reason: `group ${f.groupIds.join(',') || 'none'} is not a support group` }
  if (f.messages === 0) return { kind: 'ignore', reason: 'no messages' }
  // Only the account's automatic greeting (or an agent) spoke: the customer opened the chat and left. Nothing for support.
  if (f.customerMessages === 0) return { kind: 'ignore', reason: 'the customer wrote nothing' }
  if (link?.caseId) return { kind: 'linked', caseId: link.caseId, ticket: link.ticket, contactId: hint.ok ? hint.contactId : null, accountId: hint.ok ? hint.accountId : null }
  if (hint.ok && hint.ticket) return { kind: 'attach', ticket: hint.ticket, contactId: hint.contactId, accountId: hint.accountId }
  return {
    kind: 'inbox',
    contactId: hint.ok ? hint.contactId : null,
    accountId: hint.ok ? hint.accountId : null,
    verified: hint.ok,
    suggested: f.tickets[0] ?? null,
  }
}

/** Which support group a signed-in customer's chat starts in: enterprise accounts to Enterprise Support, the rest to Technical
    Support. `vertical` is the contact's `k7_verticaltype` (100000002 = Enterprise). */
export const groupFor = (vertical: number | null, groups: { consumer: number; enterprise: number }): number => (vertical === 100000002 ? groups.enterprise : groups.consumer)

/* ---------- The agent sidebar's sign-in (piece 2) ----------

   The sidebar is a portal page framed by LiveChat's agent app. The agent signs in with LiveChat (OAuth, the app's client id); the
   server checks the token with LiveChat's accounts service and gives the frame a short pass of its own, signed like the hint. The
   pass travels as a bearer header, not a cookie: a framed page on another site cannot count on its cookies. */

/** What LiveChat's `GET /v2/info` answers for an access token (the fields the portal reads). */
export type TokenInfo = { account_id?: unknown; client_id?: unknown; organization_id?: unknown; expires_in?: unknown; scope?: unknown }
export type TokenCheck = { ok: true; accountId: string; expiresIn: number } | { ok: false; reason: 'malformed' | 'wrong-client' | 'wrong-organization' | 'expired' }

/** A token counts only when it was issued to this portal's app (client id) for K7's own LiveChat organisation. */
export const checkTokenInfo = (info: TokenInfo | null, want: { clientId: string; organizationId: string }): TokenCheck => {
  if (!info || typeof info.account_id !== 'string' || !info.account_id) return { ok: false, reason: 'malformed' }
  if (!want.clientId || info.client_id !== want.clientId) return { ok: false, reason: 'wrong-client' }
  if (!want.organizationId || String(info.organization_id ?? '').toLowerCase() !== want.organizationId.toLowerCase()) return { ok: false, reason: 'wrong-organization' }
  const expiresIn = Number(info.expires_in)
  if (!Number.isFinite(expiresIn) || expiresIn <= 0) return { ok: false, reason: 'expired' }
  return { ok: true, accountId: info.account_id, expiresIn }
}

export type AgentPass = { accountId: string; email: string; name: string; exp: number }
export type PassCheck = ({ ok: true } & AgentPass) | { ok: false; reason: 'missing' | 'malformed' | 'bad-signature' | 'expired' }
/** Eight hours, LiveChat's own token life; never longer than the LiveChat token it was made from. */
export const AGENT_PASS_TTL_MS = 8 * 60 * 60 * 1000

export const signAgentPass = (p: Omit<AgentPass, 'exp'>, secret: string, now = Date.now(), ttlMs = AGENT_PASS_TTL_MS): { pass: string; exp: number } => {
  if (!secret) throw new Error('No signing secret for the sidebar pass.')
  const exp = Math.floor((now + Math.min(ttlMs, AGENT_PASS_TTL_MS)) / 1000)
  const body = Buffer.from(JSON.stringify({ a: p.accountId, e: p.email, n: p.name, x: exp })).toString('base64url')
  return { pass: `${body}.${mac(`pass:${body}`, secret)}`, exp }
}

export const readAgentPass = (pass: string | null | undefined, secret: string, now = Date.now()): PassCheck => {
  if (!pass || !secret) return { ok: false, reason: 'missing' }
  const [body, sig, extra] = pass.split('.')
  if (!body || !sig || extra !== undefined) return { ok: false, reason: 'malformed' }
  const expect = Buffer.from(mac(`pass:${body}`, secret))
  const given = Buffer.from(sig)
  if (expect.length !== given.length || !timingSafeEqual(expect, given)) return { ok: false, reason: 'bad-signature' }
  let d: Record<string, unknown>
  try {
    d = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>
  } catch {
    return { ok: false, reason: 'malformed' }
  }
  const exp = Number(d.x)
  if (!Number.isFinite(exp) || exp * 1000 < now) return { ok: false, reason: 'expired' }
  return { ok: true, accountId: String(d.a ?? ''), email: String(d.e ?? ''), name: String(d.n ?? ''), exp }
}

/** The bearer value of an `Authorization` header, or null. */
export const bearer = (header: string | null): string | null => {
  const m = /^Bearer\s+(\S+)$/i.exec(header ?? '')
  return m ? m[1]! : null
}
