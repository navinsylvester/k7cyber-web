import 'server-only'
import configPromise from '@payload-config'
import { getPayload, type Where } from 'payload'

import { canonicalCountry, canonicalState } from '@/lib/geo'

import { audit } from './audit'
import { notify } from './notify'
import { orgVars } from './notify-model'
import { legalChanges, normaliseLegal, validateDetails, validateLegal, waiverAskBlocked, type LegalEdit, type LegalIdentity, type OrgDetails } from './organisation-model'
import { normaliseWebsite, type FieldErrors } from './registration-model'
import type { OrgScope } from './scope'
import type { K7Context, PartnerContext } from './session'
import { getPartnerSettings } from './settings'
import { canMoveOrg, ORG_STATUS_LABEL, type OrgStatus } from './status'
import { findPartnerUserByEmail, toOrg, type PartnerOrg } from './users'
import { certificateGateCloses } from './deals-model'
import type { Recipient } from './notify'

/* The organisation after approval (02-build-plan.md M3, 01-requirements.md §2 and FR-REG-07): what the Partner Admin may change
   at once (the details), what goes through K7 (the legal identity, as one pending edit the Channel Manager approves or
   declines), and the Channel Manager's own levers: suspension with a reason (every sign-in refused, every session ended on its
   next request), reinstatement, and the certificate waiver of decision 8. Every move writes one audit row; the people concerned
   are told through `notify`. Nothing here touches Dynamics: the account was created once by the outbox (decision 2) and an
   approved legal-name change is for the CRM admin to carry over by hand until an `account.update` job exists. */

const db = () => getPayload({ config: configPromise })
type Doc = Record<string, unknown>

export const PARTNER_ORG = '/partners/portal/organisation'
export const K7_PARTNERS = '/partners/portal/k7/partners'

const update = async (id: string, data: Record<string, unknown>): Promise<PartnerOrg> => {
  const payload = await db()
  const doc = await payload.update({ collection: 'partner-orgs', id, data: data as never, depth: 0, overrideAccess: true })
  return toOrg(doc as unknown as Doc)
}

/* ---------- Reads ---------- */

export const loadOrg = async (id: string): Promise<PartnerOrg | null> => {
  if (!id) return null
  try {
    const payload = await db()
    return toOrg((await payload.findByID({ collection: 'partner-orgs', id, depth: 0, overrideAccess: true })) as unknown as Doc)
  } catch {
    return null
  }
}

/** The organisation of a partner scope, re-read (the session's copy is the request's; a form posts against the latest row). */
export const scopedOrg = (scope: OrgScope): Promise<PartnerOrg | null> => loadOrg(scope.orgId)

export const findOrgByPartnerId = async (partnerId: string): Promise<PartnerOrg | null> => {
  const n = partnerId.trim().toUpperCase()
  if (!/^K7P-\d{5}$/.test(n)) return null
  const payload = await db()
  const r = await payload.find({ collection: 'partner-orgs', where: { partnerId: { equals: n } }, limit: 1, depth: 0, overrideAccess: true })
  const doc = r.docs[0] as unknown as Doc | undefined
  return doc ? toOrg(doc) : null
}

export type OrgFilter = { status?: OrgStatus | 'edits' | 'waivers' | 'all'; q?: string; page?: number; limit?: number }
export type OrgPage = { rows: PartnerOrg[]; total: number; page: number; totalPages: number }

/** The K7 ledger of every organisation: newest first; `edits` lists the ones with a legal edit waiting. */
export const listOrgs = async (f: OrgFilter = {}): Promise<OrgPage> => {
  const payload = await db()
  const status = f.status ?? 'all'
  const parts: Where[] = []
  if (status === 'edits') parts.push({ pendingLegalEdit: { exists: true } })
  else if (status === 'waivers') parts.push({ waiverRequest: { exists: true } })
  else if (status !== 'all') parts.push({ status: { equals: status } })
  const q = f.q?.trim()
  if (q) parts.push({ or: [{ partnerId: { like: q } }, { name: { like: q } }, { tradeName: { like: q } }, { city: { like: q } }, { gstin: { like: q } }, { 'crm.accountCode': { like: q } }] })
  const limit = f.limit ?? 25
  const page = Math.max(1, f.page ?? 1)
  const r = await payload.find({ collection: 'partner-orgs', where: parts.length ? { and: parts } : {}, sort: '-createdAt', limit, page, depth: 0, overrideAccess: true })
  const rows = (r.docs as unknown as Doc[]).map(toOrg).filter((o) => (status !== 'edits' || o.pendingLegalEdit) && (status !== 'waivers' || o.waiverRequest))
  return { rows, total: r.totalDocs, page: r.page ?? page, totalPages: r.totalPages }
}

export const orgCounts = async (): Promise<{ approved: number; suspended: number; edits: number; waivers: number }> => {
  const payload = await db()
  const [a, s, e, w] = await Promise.all([
    payload.count({ collection: 'partner-orgs', where: { status: { equals: 'approved' } }, overrideAccess: true }),
    payload.count({ collection: 'partner-orgs', where: { status: { equals: 'suspended' } }, overrideAccess: true }),
    payload.count({ collection: 'partner-orgs', where: { pendingLegalEdit: { exists: true } }, overrideAccess: true }),
    payload.find({ collection: 'partner-orgs', where: { waiverRequest: { exists: true } }, limit: 500, depth: 0, overrideAccess: true }),
  ])
  return { approved: a.totalDocs, suspended: s.totalDocs, edits: e.totalDocs, waivers: (w.docs as unknown as Doc[]).map(toOrg).filter((o) => o.waiverRequest).length }
}

/* ---------- The Partner Admin's edits ---------- */

export type SaveResult<T = PartnerOrg> = { ok: true; org: T } | { ok: false; errors: FieldErrors }

/** The details change at once: trade name, address, website. Not the legal identity, and not the K7 region (K7 assigns it). */
export const saveOrgDetails = async (me: PartnerContext, d: OrgDetails): Promise<SaveResult> => {
  const country = canonicalCountry(d.country) || d.country.trim()
  const details = { ...d, country, state: canonicalState(country, d.state) || d.state.trim() }
  const errors = validateDetails(details)
  if (Object.keys(errors).length) return { ok: false, errors }
  const before = (await loadOrg(me.scope.orgId)) ?? me.org
  const data = { tradeName: d.tradeName.trim(), address: d.address.trim(), city: d.city.trim(), state: details.state, country, pin: d.pin.trim(), website: normaliseWebsite(d.website) }
  const org = await update(me.scope.orgId, data)
  const changed = (Object.keys(data) as (keyof typeof data)[]).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(data[k]))
  if (changed.length) await audit({ actor: me.actor, object: 'partner-orgs', objectId: org.id, objectLabel: org.partnerId, action: 'org.details-updated', orgId: org.id, comment: `Changed: ${changed.join(', ')}`, meta: { before: Object.fromEntries(changed.map((k) => [k, before[k]])), after: Object.fromEntries(changed.map((k) => [k, data[k]])) } })
  return { ok: true, org }
}

/** A change to the legal name, GSTIN or PAN is proposed, not made: it waits for a Channel Manager (FR-REG-07). One at a time. */
export const proposeLegalEdit = async (me: PartnerContext, l: LegalIdentity, reason: string): Promise<SaveResult> => {
  const current = (await loadOrg(me.scope.orgId)) ?? me.org
  if (current.pendingLegalEdit) return { ok: false, errors: { pending: 'An edit is already waiting for K7. Withdraw it to propose another.' } }
  const errors = validateLegal(l)
  if (Object.keys(errors).length) return { ok: false, errors }
  const next = normaliseLegal(l)
  const changes = legalChanges(current, next)
  if (!changes.length) return { ok: false, errors: { none: 'Nothing changed.' } }
  if (reason.trim().length < 3) return { ok: false, errors: { reason: 'Tell K7 why the identity changes.' } }
  const edit: LegalEdit = { ...next, proposedAt: new Date().toISOString(), proposedBy: { id: me.user.id, name: me.user.name, email: me.user.email }, reason: reason.trim() }
  const org = await update(current.id, { pendingLegalEdit: edit })
  const summary = changes.map((c) => `${c.label}: ${c.from || '—'} → ${c.to || '—'}`).join('; ')
  await audit({ actor: me.actor, object: 'partner-orgs', objectId: org.id, objectLabel: org.partnerId, action: 'org.legal-edit-proposed', orgId: org.id, comment: `${summary}. Reason: ${edit.reason}` })
  await notify({
    event: 'org.legal-edit-proposed',
    vars: orgVars(org),
    subject: `${org.partnerId} asks to change its legal identity`,
    body: `${org.name}: ${summary}. Reason: ${edit.reason}. Approve or decline it on the partner's sheet.`,
    href: `${K7_PARTNERS}/${org.partnerId}`,
    to: { kind: 'staff', role: 'channelManager' },
  })
  return { ok: true, org }
}

export const withdrawLegalEdit = async (me: PartnerContext): Promise<PartnerOrg> => {
  const current = (await loadOrg(me.scope.orgId)) ?? me.org
  if (!current.pendingLegalEdit) return current
  const org = await update(current.id, { pendingLegalEdit: null })
  await audit({ actor: me.actor, object: 'partner-orgs', objectId: org.id, objectLabel: org.partnerId, action: 'org.legal-edit-withdrawn', orgId: org.id })
  return org
}

/* ---------- The Channel Manager's decisions ---------- */

export type LegalDecision = 'approve' | 'decline'

/** Approve applies the proposed identity and clears the edit; decline clears it with a note the organisation's admins read. */
export const decideLegalEdit = async (o: PartnerOrg, decision: LegalDecision, note: string, me: K7Context): Promise<{ ok: true; org: PartnerOrg } | { ok: false; error: string }> => {
  const org = (await loadOrg(o.id)) ?? o
  const edit = org.pendingLegalEdit
  if (!edit) return { ok: false, error: 'No legal-identity edit is waiting.' }
  const comment = note.trim()
  if (decision === 'decline' && comment.length < 3) return { ok: false, error: 'Tell the partner why not.' }
  const changes = legalChanges(org, edit)
  const summary = changes.map((c) => `${c.label}: ${c.from || '—'} → ${c.to || '—'}`).join('; ') || 'no change'
  const data: Record<string, unknown> = { pendingLegalEdit: null }
  if (decision === 'approve') Object.assign(data, { name: edit.name, gstin: edit.gstin, pan: edit.pan })
  const saved = await update(org.id, data)
  await audit({ actor: me.actor, object: 'partner-orgs', objectId: saved.id, objectLabel: saved.partnerId, action: decision === 'approve' ? 'org.legal-edit-approved' : 'org.legal-edit-declined', orgId: saved.id, comment: `${summary}${comment ? `. ${comment}` : ''}`, meta: { edit } })
  await notify({
    event: decision === 'approve' ? 'org.legal-edit-approved' : 'org.legal-edit-declined',
    vars: orgVars(saved),
    subject: decision === 'approve' ? `Your legal identity change is approved` : `Your legal identity change was not accepted`,
    body: decision === 'approve' ? `K7 has approved the change: ${summary}.${comment ? ` ${comment}` : ''}${changes.some((c) => c.field === 'name') ? ' Your partner ID is unchanged.' : ''}` : `K7 did not accept the change (${summary}). Reason: ${comment}. Your organisation keeps its current identity; you may propose another edit.`,
    href: PARTNER_ORG,
    to: { kind: 'org', orgId: saved.id, roles: ['admin'] },
  })
  return { ok: true, org: saved }
}

/** Suspend (with the reason every user reads) or reinstate. Sessions end on their next request; the door refuses codes. */
export const setOrgStatus = async (o: PartnerOrg, to: OrgStatus, reason: string, me: K7Context): Promise<{ ok: true; org: PartnerOrg } | { ok: false; error: string }> => {
  const org = (await loadOrg(o.id)) ?? o
  if (!canMoveOrg(org.status, to)) return { ok: false, error: `The organisation is already ${ORG_STATUS_LABEL[org.status].toLowerCase()}.` }
  const comment = reason.trim()
  if (to === 'suspended' && comment.length < 3) return { ok: false, error: 'Give the reason; every user of the organisation reads it.' }
  const now = new Date().toISOString()
  const saved = await update(org.id, to === 'suspended' ? { status: 'suspended', suspendedAt: now, suspendedReason: comment } : { status: 'approved', suspendedAt: null, suspendedReason: '' })
  await audit({ actor: me.actor, object: 'partner-orgs', objectId: saved.id, objectLabel: saved.partnerId, action: to === 'suspended' ? 'org.suspended' : 'org.reinstated', from: org.status, to, orgId: saved.id, comment })
  await notify({
    event: to === 'suspended' ? 'org.suspended' : 'org.reinstated',
    vars: orgVars(saved),
    subject: to === 'suspended' ? `${saved.name}: access to the K7 Partner Portal is suspended` : `${saved.name}: access to the K7 Partner Portal is restored`,
    body: to === 'suspended' ? `K7 has suspended your organisation's access. Reason: ${comment}. No one from ${saved.name} can sign in until a Channel Manager reinstates it.` : `Your organisation's access is restored. You can sign in again.${comment ? ` ${comment}` : ''}`,
    href: '/partners/portal',
    to: { kind: 'org', orgId: saved.id },
  })
  return { ok: true, org: saved }
}

/** The K7 region, which the Channel Manager assigns (on approval, and here after it); one of the settings' regions. */
/** The K7 region (one of the settings' list, which decides collateral and schemes) and the territory in words (tester round,
    2026-12-07: the countries, states or cities the partner covers, which no list holds). One audit row per field changed. */
export const setOrgArea = async (o: PartnerOrg, region: string, territory: string, me: K7Context): Promise<{ ok: true; org: PartnerOrg; changed: boolean } | { ok: false; error: string }> => {
  const settings = await getPartnerSettings()
  if (settings.regions.length && !settings.regions.some((r) => r.code === region)) return { ok: false, error: 'Pick one of the K7 regions.' }
  const t = territory.trim().replace(/\r\n/g, '\n')
  if (t.length > 1000) return { ok: false, error: 'The territory is at most 1,000 characters.' }
  const regionChanged = Boolean(region) && !(o.regions.length === 1 && o.regions[0] === region)
  const territoryChanged = t !== o.territory
  if (!regionChanged && !territoryChanged) return { ok: true, org: o, changed: false }
  const saved = await update(o.id, { ...(regionChanged ? { regions: [region] } : {}), ...(territoryChanged ? { territory: t } : {}) })
  if (regionChanged) await audit({ actor: me.actor, object: 'partner-orgs', objectId: saved.id, objectLabel: saved.partnerId, action: 'org.region-set', from: o.regions.join(', '), to: region, orgId: saved.id })
  if (territoryChanged) await audit({ actor: me.actor, object: 'partner-orgs', objectId: saved.id, objectLabel: saved.partnerId, action: 'org.territory-set', from: o.territory.slice(0, 200), to: t.slice(0, 200), orgId: saved.id })
  return { ok: true, org: saved, changed: true }
}

/* ---------- The certificate waiver (decision 8) and the partner's request for one (tester round, 2026-12-07) ---------- */

const today = (): string => new Date().toISOString().slice(0, 10)
const isCertified = (o: PartnerOrg, day = today()): boolean => o.certificate.status === 'valid' && (!o.certificate.until || o.certificate.until.slice(0, 10) >= day)

/** The facts the request's rule reads, for the page and the action alike. */
export const waiverAskFacts = async (o: PartnerOrg, roles: string[]) => {
  const settings = await getPartnerSettings()
  return { gateOn: settings.deals.requireCertificate, certified: isCertified(o), waiverUntil: o.waiverUntil, request: o.waiverRequest, roles, gateCloses: certificateGateCloses(o, settings.deals.requireCertificate) }
}

/** Who hears the answer: the Partner Admins, and whoever asked when they are not one of them. */
const waiverRecipients = async (o: PartnerOrg): Promise<Recipient[]> => {
  const out: Recipient[] = [{ kind: 'org', orgId: o.id, roles: ['admin'] }]
  const email = o.waiverRequest?.byEmail
  if (email) {
    const asked = await findPartnerUserByEmail(email)
    if (asked && asked.user.orgId === o.id && !asked.user.roles.includes('admin') && asked.user.status !== 'disabled') out.push({ kind: 'user', user: asked.user })
  }
  return out
}

/** A Partner Admin or Sales user asks the Channel Managers for a waiver: why, and optionally until when. */
export const requestWaiver = async (me: PartnerContext, until: string, reason: string): Promise<{ ok: true; org: PartnerOrg } | { ok: false; error: string }> => {
  const o = await scopedOrg(me.scope)
  if (!o) return { ok: false, error: 'Your organisation was not found.' }
  const facts = await waiverAskFacts(o, me.roles)
  const blocked = waiverAskBlocked(facts, until.trim(), reason)
  if (blocked) return { ok: false, error: blocked }
  const at = new Date().toISOString()
  const request = { at, byName: me.user.name, byEmail: me.user.email, until: until.trim() || null, reason: reason.trim() }
  const saved = await update(o.id, { waiverRequest: request })
  await audit({ actor: me.actor, object: 'partner-orgs', objectId: saved.id, objectLabel: saved.partnerId, action: 'org.waiver-requested', to: request.until ?? '', orgId: saved.id, comment: request.reason })
  await notify({
    event: 'org.waiver-requested',
    vars: { ...orgVars(saved), until: request.until ?? '', reason: request.reason, requestedBy: me.user.name || me.user.email },
    subject: `Certificate waiver asked by ${saved.tradeName || saved.name} (${saved.partnerId})`,
    body: `${me.user.name || me.user.email} asks to register deals before ${saved.name} is certified${request.until ? `, until ${request.until}` : ''}. Reason: ${request.reason}`,
    href: `${K7_PARTNERS}/${saved.partnerId}`,
    to: { kind: 'staff', role: 'channelManager' },
  })
  return { ok: true, org: saved }
}

/** The certificate waiver (decision 8): until this date the organisation may register deals without a certificate. Setting it
    answers a waiting request; the Partner Admins (and whoever asked) are told the date. */
export const setWaiver = async (o: PartnerOrg, until: string | null, me: K7Context, note = ''): Promise<{ ok: true; org: PartnerOrg } | { ok: false; error: string }> => {
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) return { ok: false, error: 'A date, like 2027-03-31.' }
  if (until && until < today()) return { ok: false, error: 'The waiver must end in the future.' }
  const answered = until ? o.waiverRequest : null
  const saved = await update(o.id, { waiverUntil: until, ...(answered ? { waiverRequest: null } : {}) })
  await audit({ actor: me.actor, object: 'partner-orgs', objectId: saved.id, objectLabel: saved.partnerId, action: until ? 'org.waiver-set' : 'org.waiver-cleared', from: o.waiverUntil ?? '', to: until ?? '', orgId: saved.id, comment: [answered ? `Answers the request of ${answered.at.slice(0, 10)} by ${answered.byName || answered.byEmail}` : '', note.trim()].filter(Boolean).join('. ') || undefined })
  if (until) {
    await notify({
      event: 'org.waiver-granted',
      vars: { ...orgVars(saved), until, reason: answered?.reason ?? '', requestedBy: answered ? answered.byName || answered.byEmail : '' },
      subject: `Certificate waiver to ${until}`,
      body: `K7 lets ${saved.name} register deals without a partner certificate until ${until}.${note.trim() ? ` ${note.trim()}` : ''} Certify before then to keep registering.`,
      href: '/partners/portal/deals/new',
      to: await waiverRecipients(o),
    })
  }
  return { ok: true, org: saved }
}

/** The Channel Manager declines a waiting request, with the reason the partner reads. */
export const declineWaiver = async (o: PartnerOrg, note: string, me: K7Context): Promise<{ ok: true; org: PartnerOrg } | { ok: false; error: string }> => {
  const r = o.waiverRequest
  if (!r) return { ok: false, error: 'No waiver request is waiting.' }
  if (note.trim().length < 3) return { ok: false, error: 'Tell the partner why not.' }
  const saved = await update(o.id, { waiverRequest: null })
  await audit({ actor: me.actor, object: 'partner-orgs', objectId: saved.id, objectLabel: saved.partnerId, action: 'org.waiver-declined', from: r.until ?? '', orgId: saved.id, comment: note.trim() })
  await notify({
    event: 'org.waiver-declined',
    vars: { ...orgVars(saved), until: r.until ?? '', reason: note.trim(), requestedBy: r.byName || r.byEmail },
    subject: 'Certificate waiver not granted',
    body: `K7 did not grant the waiver ${r.byName || r.byEmail} asked for on ${r.at.slice(0, 10)}. Reason: ${note.trim()}`,
    href: '/partners/portal/certificates',
    to: await waiverRecipients(o),
  })
  return { ok: true, org: saved }
}
