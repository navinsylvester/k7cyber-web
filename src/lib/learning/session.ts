import 'server-only'
import { redirect } from 'next/navigation'

import { auth } from '@/auth'
import { isDeployed } from '@/lib/env'

import type { LActor } from './audit'
import { codeDoorAllows } from './code-door'
import { LEARNING, staffRolesFor, type Person, type StaffRole } from './model'
import { directReports, ensurePerson } from './people'
import { getLearningSettings } from './settings'

/* Who is calling the learning portal (decisions 5 and 6). Any Microsoft (agent) session of a K7 workforce account: the person row
   is found by email or made on the first visit, re-read on every request so a leaver is refused at once. No Dataverse token is
   needed here, so a session that could not reach Dataverse (`NoDataverseAccess`) is as good as any. A `learner` session from the
   test code door (decision 11) is as good as a Microsoft one while its address stays on LEARNING_CODE_DOOR. Partner and customer
   sessions count for nothing. The L&D roles come from `learning-settings.staff`; a manager is anyone with direct reports. */

export type LearnerContext = {
  kind: 'learner'
  person: Person
  email: string
  name: string
  dev: boolean
  roles: StaffRole[]
  /** Direct reports (active), read once per request; a manager has at least one. */
  reports: Person[]
  actor: LActor
}

const SIGN_IN = `${LEARNING}/sign-in`
export const safeNext = (n?: string | null): string => (n && /^\/learning(\/|$|\?)/.test(n) && !n.startsWith(SIGN_IN) ? n : '')
export const signInHref = (o: { next?: string; error?: string } = {}): string => {
  const u = new URLSearchParams()
  if (safeNext(o.next)) u.set('next', safeNext(o.next))
  if (o.error) u.set('error', o.error)
  const q = u.toString()
  return q ? `${SIGN_IN}?${q}` : SIGN_IN
}

type Found = { ok: true; me: LearnerContext } | { ok: false; why: 'none' | 'kind' | 'left' | 'door' }

const fromSession = async (): Promise<Found> => {
  const s = await auth()
  if (!s?.user) return { ok: false, why: 'none' }
  if ((s.user.kind !== 'agent' && s.user.kind !== 'learner') || !s.user.email) return { ok: false, why: 'kind' }
  if (s.user.kind === 'learner' && !codeDoorAllows(s.user.email)) return { ok: false, why: 'door' }
  const person = await ensurePerson(s.user.email, s.user.name ?? '')
  if (person.status !== 'active') return { ok: false, why: 'left' }
  const dev = s.user.kind === 'agent' && Boolean(s.user.dev)
  const [settings, reports] = await Promise.all([getLearningSettings(), directReports(person.email)])
  const roles = staffRolesFor(person.email, settings, { dev, production: isDeployed() })
  return { ok: true, me: { kind: 'learner', person, email: person.email, name: person.name || s.user.name || person.email, dev, roles, reports, actor: { email: person.email, name: person.name || person.email, kind: 'person' } } }
}

/** The signed-in employee, or the door. */
export const requireLearner = async (next?: string): Promise<LearnerContext> => {
  const r = await fromSession()
  if (!r.ok) redirect(signInHref({ next, error: r.why === 'none' ? undefined : r.why }))
  return r.me
}

/** An employee holding one of the L&D roles, or the explanation page. */
export const requireLearningRole = async (roles: StaffRole[], next?: string): Promise<LearnerContext> => {
  const me = await requireLearner(next)
  if (!roles.some((r) => me.roles.includes(r))) redirect(`${LEARNING}/no-access`)
  return me
}

/** A manager (someone with direct reports), or the explanation page. */
export const requireManager = async (next?: string): Promise<LearnerContext> => {
  const me = await requireLearner(next)
  if (!me.reports.length) redirect(`${LEARNING}/no-access?team=1`)
  return me
}

/** The employee or null, for route handlers and the header (never redirects). */
export const tryLearner = async (): Promise<LearnerContext | null> => {
  try {
    const r = await fromSession()
    return r.ok ? r.me : null
  } catch {
    return null
  }
}

/** For the door: what kind of session is here (never redirects, never makes a row). `agent` is any session this portal takes. */
export const sessionKind = async (): Promise<'none' | 'agent' | 'other'> => {
  const s = await auth()
  return !s?.user ? 'none' : (s.user.kind === 'agent' || s.user.kind === 'learner') && s.user.email ? 'agent' : 'other'
}

export const isDesk = (me: Pick<LearnerContext, 'roles'>): boolean => me.roles.includes('learningAdmin') || me.roles.includes('learningReporter')
export const isAdmin = (me: Pick<LearnerContext, 'roles'>): boolean => me.roles.includes('learningAdmin')
