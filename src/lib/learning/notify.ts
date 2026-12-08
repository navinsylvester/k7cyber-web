import 'server-only'
import configPromise from '@payload-config'
import { getPayload, type Where } from 'payload'

import { mailHtml, mailText } from '@/lib/partner/notify-model'
import { sendMail, type MailAttachment } from '@/lib/support/mail'
import { getServerSideURL } from '@/utilities/getURL'

import { LEARNING, normEmail, type StaffRole } from './model'
import { getLearningSettings } from './settings'

/* The learning bell and mail (L4). One row per recipient: a person's rows are keyed by their work email (a manager who is told
   about a report is a person too), an L&D role's rows by the role, read by everyone who holds it. Mail leaves only through
   `sendMail` (SMTP_URL, SUPPORT_MAIL_ALLOWLIST) from LEARNING_MAIL_FROM, and only while the settings' mail switch is on. A notice
   with a `key` is sent once: the sweep's assigned, due-soon and overdue notices carry one per assignment, person and cycle. */

export type LRecipient = { kind: 'person'; email: string; name?: string } | { kind: 'staff'; role: StaffRole }
export type LNotifyInput = { event: string; subject: string; body: string; href?: string; to: LRecipient | LRecipient[]; key?: string; attachments?: MailAttachment[]; linkLabel?: string; email?: boolean }
export type LNotifyResult = { bell: number; emailed: number; skipped: boolean }
export type LNotification = { id: string; at: string; event: string; subject: string; body: string; href: string; readAt: string | null }

const db = () => getPayload({ config: configPromise })
type Doc = Record<string, unknown>
const s = (v: unknown): string => (v === null || v === undefined ? '' : String(v))

const FROM = (): string => process.env.LEARNING_MAIL_FROM || 'K7 Learning <learning@k7computing.com>'
const SIGNATURE = 'K7 Learning · Learning & Development, K7 Computing'
/** The address people reach the portal at, read at run time like the partner portal's: LEARNING_PUBLIC_URL, else AUTH_URL. */
export const learningBase = (): string => (process.env.LEARNING_PUBLIC_URL || process.env.AUTH_URL || getServerSideURL()).replace(/\/api\/auth\/?$/, '').replace(/\/$/, '')
export const learningUrl = (href = LEARNING): string => (href.startsWith('http') ? href : `${learningBase()}${href}`)

/** Whether a keyed notice has gone (to anyone). */
export const noticeSent = async (key: string): Promise<boolean> => {
  const payload = await db()
  const r = await payload.count({ collection: 'learning-notifications', where: { key: { equals: key } }, overrideAccess: true })
  return r.totalDocs > 0
}

/** When the first notice under a key went out, or null. */
export const noticeSentAt = async (key: string): Promise<string | null> => {
  const payload = await db()
  const r = await payload.find({ collection: 'learning-notifications', where: { key: { equals: key } }, sort: 'createdAt', limit: 1, depth: 0, overrideAccess: true })
  return (r.docs[0] as { createdAt?: string } | undefined)?.createdAt ?? null
}

export const lnotify = async (n: LNotifyInput): Promise<LNotifyResult> => {
  if (n.key && (await noticeSent(n.key))) return { bell: 0, emailed: 0, skipped: true }
  const payload = await db()
  const settings = await getLearningSettings()
  const link = learningUrl(n.href)
  const out: LNotifyResult = { bell: 0, emailed: 0, skipped: false }
  type Target = { data: Doc; addresses: string[] }
  const targets: Target[] = []
  for (const r of Array.isArray(n.to) ? n.to : [n.to]) {
    if (r.kind === 'person') {
      const email = normEmail(r.email)
      if (email && !targets.some((t) => t.data.personEmail === email)) targets.push({ data: { audience: 'person', personEmail: email }, addresses: [email] })
    } else {
      const holders = settings.staff.filter((m) => m.roles.includes(r.role)).map((m) => m.email)
      targets.push({ data: { audience: 'staff', staffRole: r.role }, addresses: holders })
    }
  }
  for (const t of targets) {
    let emailedAt: string | null = null
    let emailError = ''
    const sentTo: string[] = []
    if ((n.email ?? true) && settings.emailEnabled) {
      for (const address of t.addresses) {
        try {
          const r = await sendMail({ to: address, from: FROM(), subject: n.subject, text: mailText({ body: n.body, link, signature: SIGNATURE }), html: mailHtml({ body: n.body, link, linkLabel: n.linkLabel || 'Open in K7 Learning', signature: SIGNATURE }), ...(n.attachments?.length ? { attachments: n.attachments } : {}) })
          if (r.sent) {
            emailedAt = new Date().toISOString()
            sentTo.push(address)
            out.emailed++
          } else emailError = r.suppressed?.length ? 'suppressed by allowlist' : 'no SMTP_URL'
        } catch (e) {
          emailError = (e as Error).message.slice(0, 200)
          console.error(`[learning notify] ${n.event} → ${address}: ${emailError}`)
        }
      }
    }
    try {
      await payload.create({ collection: 'learning-notifications', overrideAccess: true, depth: 0, data: { ...t.data, event: n.event, key: n.key ?? '', subject: n.subject, body: n.body, href: n.href ?? '', emailedAt, emailTo: sentTo.join(', '), emailError } as never })
      out.bell++
    } catch (e) {
      console.error(`[learning notify] bell row for ${n.event}: ${(e as Error).message}`)
    }
  }
  return out
}

export type LBell = { email: string; roles: StaffRole[] }

const bellWhere = (b: LBell, extra?: Where): Where => {
  const or: Where[] = [{ and: [{ audience: { equals: 'person' } }, { personEmail: { equals: normEmail(b.email) } }] }]
  if (b.roles.length) or.push({ and: [{ audience: { equals: 'staff' } }, { staffRole: { in: b.roles } }] })
  return extra ? { and: [{ or }, extra] } : { or }
}

export const unreadCount = async (b: LBell): Promise<number> => {
  const payload = await db()
  const r = await payload.count({ collection: 'learning-notifications', where: bellWhere(b, { readAt: { exists: false } }), overrideAccess: true })
  return r.totalDocs
}

export const listNotifications = async (b: LBell, limit = 50): Promise<LNotification[]> => {
  const payload = await db()
  const r = await payload.find({ collection: 'learning-notifications', where: bellWhere(b), sort: '-createdAt', limit, depth: 0, overrideAccess: true })
  return (r.docs as unknown as Doc[]).map((x) => ({ id: s(x.id), at: s(x.createdAt), event: s(x.event), subject: s(x.subject), body: s(x.body), href: s(x.href), readAt: x.readAt ? s(x.readAt) : null }))
}

export const markAllRead = async (b: LBell): Promise<number> => {
  const payload = await db()
  const r = await payload.update({ collection: 'learning-notifications', where: bellWhere(b, { readAt: { exists: false } }), data: { readAt: new Date().toISOString() } as never, overrideAccess: true, depth: 0 })
  return r.docs.length
}
