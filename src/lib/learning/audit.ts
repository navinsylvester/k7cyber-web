import 'server-only'
import configPromise from '@payload-config'
import { getPayload, type Where } from 'payload'

/* The learning trail (`learning-audit`): who did what to which record. Never throws into the caller: a lost audit row is logged,
   the move it records has already happened. */

export type LActor = { email: string; name: string; kind: 'person' | 'system' }
export const LSYSTEM: LActor = { email: '', name: 'Learning portal', kind: 'system' }

export type LAuditInput = { actor: LActor; object: string; objectId: string; objectLabel?: string; action: string; from?: string; to?: string; personEmail?: string; comment?: string }
export type LAuditRow = { id: string; at: string; actorEmail: string; actorName: string; object: string; objectId: string; objectLabel: string; action: string; from: string; to: string; personEmail: string; comment: string }

const s = (v: unknown): string => (v === null || v === undefined ? '' : String(v))

export const laudit = async (a: LAuditInput): Promise<void> => {
  try {
    const payload = await getPayload({ config: configPromise })
    await payload.create({ collection: 'learning-audit', overrideAccess: true, depth: 0, data: { actorEmail: a.actor.email, actorName: a.actor.name, action: a.action, object: a.object, objectId: a.objectId, objectLabel: a.objectLabel ?? '', personEmail: a.personEmail ?? '', from: a.from ?? '', to: a.to ?? '', comment: a.comment ?? '' } as never })
  } catch (e) {
    console.error(`[learning audit] ${a.action} ${a.object}/${a.objectId}: ${(e as Error).message}`)
  }
}

export const auditRows = async (where: Where, limit = 50): Promise<LAuditRow[]> => {
  const payload = await getPayload({ config: configPromise })
  const r = await payload.find({ collection: 'learning-audit', where, sort: '-createdAt', limit, depth: 0, overrideAccess: true })
  return (r.docs as unknown as Record<string, unknown>[]).map((x) => ({ id: s(x.id), at: s(x.createdAt), actorEmail: s(x.actorEmail), actorName: s(x.actorName), object: s(x.object), objectId: s(x.objectId), objectLabel: s(x.objectLabel), action: s(x.action), from: s(x.from), to: s(x.to), personEmail: s(x.personEmail), comment: s(x.comment) }))
}
