import 'server-only'
import configPromise from '@payload-config'
import { randomBytes } from 'crypto'
import { existsSync, readFileSync } from 'fs'
import path from 'path'
import { getPayload, type Where } from 'payload'

import { LEARNING_CERT_DIR } from '@/collections/learning/LearningRecords'
import type { Attempt } from '@/lib/partner/training-model'

import { laudit, LSYSTEM, type LActor } from './audit'
import { renderLearningCertificate } from './certificate-pdf'
import { expiryFor, lCertCurrent, lCertificateNumber, lCertState, LEARNING, lReminderDue, lScoreBand, parseLCertNumber, shouldIssue, toLCertificate, validityFor, type LCertificate, type LCertState, type LCourse, type LTrack, type Person } from './model'
import { learningUrl, lnotify } from './notify'
import { getLearningSettings } from './settings'

/* Certificates (decision 4, L5): issued when a person passes a certifying course (or completes one without a test), unless a
   current certificate stands outside the reminder window; inside it, or after expiry or revocation, the new one supersedes the
   old. The PDF is drawn once and kept under LEARNING_CERTIFICATE_DIR (redrawn if lost), emailed with the notice, and served only
   through the portal: to its holder, and to L&D. Verification is a page for signed-in staff. */

export const MY_CERTIFICATES = `${LEARNING}/certificates`
export const DESK_CERTIFICATES = `${LEARNING}/desk/certificates`
export const VERIFY = `${LEARNING}/verify`
export const certHref = (c: Pick<LCertificate, 'id'>): string => `${MY_CERTIFICATES}/${c.id}`
export const verifyUrlFor = (number: string): string => learningUrl(`${VERIFY}/${number}`)

const db = () => getPayload({ config: configPromise })
type Doc = Record<string, unknown>
const rel = (id: string): number | string => (/^\d+$/.test(id) ? Number(id) : id)

const find = async (where: Where, limit = 5000): Promise<LCertificate[]> => {
  const payload = await db()
  const r = await payload.find({ collection: 'learning-certificates', where, limit, depth: 0, sort: '-issuedAt', overrideAccess: true })
  return (r.docs as unknown as Doc[]).map(toLCertificate)
}

export const certificatesOf = (personId: string): Promise<LCertificate[]> => find({ person: { equals: rel(personId) } })

export const loadCertificate = async (id: string): Promise<LCertificate | null> => {
  if (!/^\d+$/.test(id)) return null
  try {
    const payload = await db()
    return toLCertificate((await payload.findByID({ collection: 'learning-certificates', id: Number(id), depth: 0, overrideAccess: true })) as unknown as Doc)
  } catch {
    return null
  }
}

export const findByNumber = async (raw: string): Promise<LCertificate | null> => {
  const number = parseLCertNumber(raw)
  return number ? ((await find({ number: { equals: number } }, 1))[0] ?? null) : null
}

const newNumber = async (): Promise<string> => {
  for (let i = 0; i < 8; i++) {
    const n = lCertificateNumber(randomBytes(6))
    if (!(await find({ number: { equals: n } }, 1)).length) return n
  }
  throw new Error('no free certificate number after eight draws')
}

/* ---------- The PDF ---------- */

export const certificateFileName = (c: Pick<LCertificate, 'number'>): string => `${c.number}.pdf`

const drawAndStore = async (c: LCertificate): Promise<{ bytes: Uint8Array; fileId: string }> => {
  const settings = await getLearningSettings()
  const bytes = await renderLearningCertificate({ certificate: c, verifyUrl: verifyUrlFor(c.number), settings: settings.certificates })
  const payload = await db()
  const file = await payload.create({ collection: 'learning-certificate-files', overrideAccess: true, depth: 0, data: { number: c.number } as never, file: { data: Buffer.from(bytes), mimetype: 'application/pdf', name: certificateFileName(c), size: bytes.length } })
  const fileId = String(file.id)
  await payload.update({ collection: 'learning-certificates', id: Number(c.id), overrideAccess: true, depth: 0, data: { file: Number(fileId) } as never })
  return { bytes, fileId }
}

/** The PDF's bytes: the stored file, else drawn again and stored (a lost file is not a lost certificate). */
export const certificateBytes = async (c: LCertificate): Promise<{ bytes: Uint8Array; name: string }> => {
  if (c.fileId) {
    try {
      const payload = await db()
      const f = (await payload.findByID({ collection: 'learning-certificate-files', id: Number(c.fileId), depth: 0, overrideAccess: true })) as unknown as Doc
      const full = path.join(LEARNING_CERT_DIR, String(f.filename ?? ''))
      if (full.startsWith(LEARNING_CERT_DIR + path.sep) && existsSync(full)) return { bytes: new Uint8Array(readFileSync(full)), name: certificateFileName(c) }
    } catch {
      /* drawn again below */
    }
  }
  return { bytes: (await drawAndStore(c)).bytes, name: certificateFileName(c) }
}

export const servePdf = (file: { bytes: Uint8Array; name: string }, o: { inline?: boolean } = {}): Response =>
  new Response(Buffer.from(file.bytes), { status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `${o.inline ? 'inline' : 'attachment'}; filename="${file.name}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Length': String(file.bytes.length) } })

/* ---------- Issue ---------- */

export const issueCertificate = async (person: Person, o: { course: LCourse; track: LTrack | null; attempt: Attempt | null }, at = new Date()): Promise<LCertificate | null> => {
  const settings = await getLearningSettings()
  const existing = await find({ and: [{ person: { equals: rel(person.id) } }, { course: { equals: rel(o.course.id) } }] })
  const decision = shouldIssue(existing, o.course.id, settings.certificates.reminderDays, at)
  if (!decision.issue) return null
  const number = await newNumber()
  const issuedAt = at.toISOString()
  const score = o.attempt?.score ?? null
  const payload = await db()
  const doc = await payload.create({
    collection: 'learning-certificates',
    overrideAccess: true,
    depth: 0,
    data: { number, status: 'valid', person: Number(person.id), personName: person.name || person.email, personEmail: person.email, department: person.department, course: Number(o.course.id), courseTitle: o.course.title, courseVersion: o.course.version, trackName: o.track?.name ?? '', attempt: o.attempt ? Number(o.attempt.id) : null, score, band: lScoreBand(score, settings.certificates), issuedAt, expiresAt: expiryFor(issuedAt, validityFor(o.course, settings.certificates)), reminded: {} } as never,
  })
  const cert = toLCertificate(doc as unknown as Doc)
  if (decision.supersede) {
    for (const old of existing.filter((c) => lCertCurrent(c, at))) {
      await payload.update({ collection: 'learning-certificates', id: Number(old.id), overrideAccess: true, depth: 0, data: { status: 'superseded', supersededBy: number } as never })
      await laudit({ actor: LSYSTEM, object: 'learning-certificates', objectId: old.id, objectLabel: old.number, action: 'certificate.superseded', from: 'valid', to: 'superseded', personEmail: person.email, comment: `by ${number}` })
    }
  }
  const { bytes } = await drawAndStore(cert)
  await laudit({ actor: LSYSTEM, object: 'learning-certificates', objectId: cert.id, objectLabel: number, action: 'certificate.issued', to: `${o.course.title} · ${cert.expiresAt ? `to ${cert.expiresAt.slice(0, 10)}` : 'no expiry'}`, personEmail: person.email })
  await lnotify({
    event: 'certificate.issued',
    subject: `Your certificate: ${o.course.title}`,
    body: `${score !== null ? `You passed “${o.course.title}” with ${score}% (${cert.band}).` : `You completed “${o.course.title}”.`} Your certificate ${number} is attached${cert.expiresAt ? ` and stands to ${cert.expiresAt.slice(0, 10).split('-').reverse().join('-')}` : ''}; it is also in Certificates on K7 Learning.`,
    href: certHref(cert),
    to: { kind: 'person', email: person.email, name: person.name },
    attachments: [{ filename: certificateFileName(cert), content: Buffer.from(bytes), contentType: 'application/pdf' }],
    linkLabel: 'Open the certificate',
  })
  return { ...cert }
}

/* ---------- Read for a person, verify, revoke ---------- */

/** The holder's own certificate, or any for L&D. */
export const loadCertificateFor = async (me: { person: Person; roles: string[] }, id: string): Promise<LCertificate | null> => {
  const c = await loadCertificate(id)
  if (!c) return null
  return c.personId === me.person.id || me.roles.includes('learningAdmin') || me.roles.includes('learningReporter') ? c : null
}

export type LVerify = { number: string; state: LCertState; holder: string; department: string; course: string; version: number; issuedAt: string | null; expiresAt: string | null }

export const verifyCertificate = async (raw: string, at = new Date()): Promise<LVerify | null> => {
  const c = await findByNumber(raw)
  if (!c) return null
  const settings = await getLearningSettings()
  return { number: c.number, state: lCertState(c, settings.certificates.reminderDays, at), holder: c.personName, department: c.department, course: c.courseTitle, version: c.courseVersion, issuedAt: c.issuedAt, expiresAt: c.expiresAt }
}

export const revokeCertificate = async (c: LCertificate, reason: string, actor: LActor): Promise<{ ok: true } | { ok: false; error: string }> => {
  if (!reason.trim()) return { ok: false, error: 'Give the reason for revoking it.' }
  if (c.status === 'revoked') return { ok: false, error: 'It is revoked already.' }
  const payload = await db()
  await payload.update({ collection: 'learning-certificates', id: Number(c.id), overrideAccess: true, depth: 0, data: { status: 'revoked', revokedAt: new Date().toISOString(), revokedBy: actor.email, revokedReason: reason.trim() } as never })
  await laudit({ actor, object: 'learning-certificates', objectId: c.id, objectLabel: c.number, action: 'certificate.revoked', from: c.status, to: 'revoked', personEmail: c.personEmail, comment: reason.trim() })
  await lnotify({ event: 'certificate.revoked', subject: `Certificate ${c.number} revoked`, body: `Your certificate ${c.number} for “${c.courseTitle}” has been revoked by L&D: ${reason.trim().replace(/[.\s]+$/, '')}. The course's test is open again.`, href: `${LEARNING}/courses/${c.courseId}`, to: { kind: 'person', email: c.personEmail, name: c.personName } })
  return { ok: true }
}

/* ---------- The desk ---------- */

export type CertView = 'current' | 'expiring' | 'expired' | 'revoked' | 'all'
export type CertRow = { c: LCertificate; state: LCertState }

export const certificateLedger = async (view: CertView, at = new Date()): Promise<CertRow[]> => {
  const settings = await getLearningSettings()
  const rows = (await find({})).map((c) => ({ c, state: lCertState(c, settings.certificates.reminderDays, at) }))
  return rows.filter((r) => (view === 'all' ? true : view === 'current' ? r.state === 'valid' || r.state === 'expiring' : view === 'expired' ? r.state === 'expired' || r.state === 'superseded' : r.state === view))
}

/* ---------- The sweep's certificate pass ---------- */

export type CertSweep = { expired: number; reminded: number }

export const sweepCertificates = async (at = new Date()): Promise<CertSweep> => {
  const settings = await getLearningSettings()
  const payload = await db()
  const out: CertSweep = { expired: 0, reminded: 0 }
  for (const c of await find({ status: { equals: 'valid' } })) {
    if (c.expiresAt && new Date(c.expiresAt).getTime() < at.getTime()) {
      await payload.update({ collection: 'learning-certificates', id: Number(c.id), overrideAccess: true, depth: 0, data: { status: 'expired' } as never })
      await laudit({ actor: LSYSTEM, object: 'learning-certificates', objectId: c.id, objectLabel: c.number, action: 'certificate.expired', from: 'valid', to: 'expired', personEmail: c.personEmail })
      await lnotify({ event: 'certificate.expired', key: `cert-expired:${c.id}`, subject: `Certificate expired: ${c.courseTitle}`, body: `Your certificate ${c.number} for “${c.courseTitle}” expired on ${c.expiresAt.slice(0, 10).split('-').reverse().join('-')}. Take the course's test again to renew it.`, href: `${LEARNING}/courses/${c.courseId}`, to: { kind: 'person', email: c.personEmail, name: c.personName } })
      out.expired++
      continue
    }
    const due = lReminderDue(c, settings.certificates.reminderDays, at)
    if (due === null) continue
    await payload.update({ collection: 'learning-certificates', id: Number(c.id), overrideAccess: true, depth: 0, data: { reminded: { ...c.reminded, [String(due)]: at.toISOString() } } as never })
    await lnotify({ event: 'certificate.expiring', key: `cert-reminder:${c.id}:${due}`, subject: `Certificate expiring: ${c.courseTitle}`, body: `Your certificate ${c.number} for “${c.courseTitle}” expires on ${c.expiresAt!.slice(0, 10).split('-').reverse().join('-')}. The test is open again: pass it to renew the certificate.`, href: `${LEARNING}/courses/${c.courseId}`, to: { kind: 'person', email: c.personEmail, name: c.personName }, linkLabel: 'Recertify' })
    out.reminded++
  }
  return out
}
