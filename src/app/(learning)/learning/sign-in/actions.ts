'use server'

import { AuthError } from 'next-auth'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { signIn } from '@/auth'
import { devAgentDoorEnabled } from '@/lib/dataverse/auth'
import { isDeployed } from '@/lib/env'
import { LEARNING_DEVCODE_COOKIE, LEARNING_OTP_COOKIE, LEARNING_OTP_PURPOSE, codeDoorAllows } from '@/lib/learning/code-door'
import { LEARNING } from '@/lib/learning/model'
import { findPersonByEmail } from '@/lib/learning/people'
import { safeNext } from '@/lib/learning/session'
import { mailAllowed, mailAllowlist, mailConfigured, sendMail } from '@/lib/support/mail'
import { OTP_TTL_SECONDS, canSend, canSendFrom, clientKey, isEmail, issueOtp, normaliseEmail, verifyOtp } from '@/lib/support/otp'

/* The learning doors. Microsoft for every K7 employee (decision 5), the probe user in development when SUPPORT_DEV_AGENT=probe, and
   the test code door (decision 11): an address on LEARNING_CODE_DOOR asks for a code, the code's signed token rides in an httpOnly
   cookie scoped to /learning, and the `learning-code` provider turns the verified code into a `learner` session. The partner door's
   rules: the mail allowlist, the per-address and per-client limits, the code on screen only where no mail can go. */

const SIGN_IN = `${LEARNING}/sign-in`
const CODE = `${SIGN_IN}/code`
const PATH = LEARNING
const secure = () => process.env.NODE_ENV === 'production'

export async function learningSignIn(form: FormData): Promise<void> {
  const next = safeNext(String(form.get('next') ?? '')) || LEARNING
  const provider = String(form.get('provider') ?? 'microsoft-entra-id')
  if (provider === 'dev-agent') {
    if (!devAgentDoorEnabled()) redirect(`${SIGN_IN}?error=dev`)
    try {
      await signIn('dev-agent', { redirectTo: next })
    } catch (e) {
      if (e instanceof AuthError) redirect(`${SIGN_IN}?error=probe`)
      throw e
    }
  }
  await signIn('microsoft-entra-id', { redirectTo: next })
}

const back = (error: string, email?: string, next?: string): never => {
  const u = new URLSearchParams({ error, door: 'code' })
  if (email) u.set('email', email)
  if (next) u.set('next', next)
  redirect(`${SIGN_IN}?${u.toString()}`)
}

const codeUrl = (email: string, next?: string, extra: Record<string, string> = {}) => {
  const u = new URLSearchParams({ email, ...extra })
  if (next) u.set('next', next)
  return `${CODE}?${u.toString()}`
}

/** The partner door's rule: the on-screen code is for the developer's own machine, or a host with the mail allowlist set. */
const showCodeHere = async (): Promise<boolean> => {
  if (process.env.SUPPORT_DEV_SHOW_CODE !== '1' || isDeployed() || mailConfigured()) return false
  if (mailAllowlist()) return true
  const h = await headers()
  if (h.get('x-forwarded-for') || h.get('x-forwarded-proto') || h.get('x-forwarded-host')) return false
  const host = (h.get('host') ?? '').toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '')
  return host === 'localhost' || host === '127.0.0.1' || host === '::1'
}

const sendCode = async (email: string, next?: string) => {
  const person = await findPersonByEmail(email).catch(() => null)
  const { code, token } = issueOtp({ email, purpose: LEARNING_OTP_PURPOSE, firstName: person?.name || undefined, next })
  const jar = await cookies()
  jar.set(LEARNING_OTP_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: secure(), path: PATH, maxAge: OTP_TTL_SECONDS })
  const r = await sendMail({
    to: email,
    from: process.env.LEARNING_MAIL_FROM || 'K7 Learning <learning@k7computing.com>',
    subject: `${code} is your K7 Learning test code`,
    text: `Your one-time code is ${code}. It is valid for 10 minutes.\n\nUse it to sign in to K7 Learning with a test account. If you did not ask for this, ignore this email.\n\nK7 Learning`,
    html: `<p style="font:16px/1.5 Arial,sans-serif">Your one-time code is</p><p style="font:600 32px/1 'Courier New',monospace;letter-spacing:.2em">${code}</p><p style="font:14px/1.5 Arial,sans-serif;color:#555">Valid for 10 minutes. Use it to sign in to K7 Learning with a test account. If you did not ask for this, ignore this email.</p>`,
  })
  if (!r.sent && (await showCodeHere())) jar.set(LEARNING_DEVCODE_COOKIE, code, { httpOnly: true, sameSite: 'lax', secure: secure(), path: PATH, maxAge: OTP_TTL_SECONDS })
  else jar.delete(LEARNING_DEVCODE_COOKIE)
}

/** Step 1: a listed test address gets a code. Anything else is told the door does not know it. */
export async function requestLearningCode(form: FormData): Promise<void> {
  const email = normaliseEmail(String(form.get('email') ?? ''))
  const next = safeNext(String(form.get('next') ?? '')) || undefined
  if (!isEmail(email)) back('email', '', next)
  if (!codeDoorAllows(email)) back('door', email, next)
  if (!mailAllowed(email)) back('allowlist', email, next)
  if (!canSend(email) || !canSendFrom(clientKey(await headers()))) back('rate', email, next)
  await sendCode(email, next)
  redirect(codeUrl(email, next))
}

/** Step 2: the code against the cookie's token; the `learning-code` provider verifies again and makes the session. */
export async function verifyLearningCode(form: FormData): Promise<void> {
  const code = String(form.get('code') ?? '').replace(/\D/g, '')
  const email = normaliseEmail(String(form.get('email') ?? ''))
  const next = safeNext(String(form.get('next') ?? '')) || undefined
  if (!codeDoorAllows(email)) back('door', email, next)
  const jar = await cookies()
  const token = jar.get(LEARNING_OTP_COOKIE)?.value
  const check = verifyOtp(token, code, { consume: false })
  if (!check.ok) redirect(codeUrl(email, next, { error: check.reason }))
  jar.delete(LEARNING_OTP_COOKIE)
  jar.delete(LEARNING_DEVCODE_COOKIE)
  try {
    await signIn('learning-code', { token, code, redirectTo: next ?? LEARNING })
  } catch (e) {
    if (e instanceof AuthError) redirect(codeUrl(email, next, { error: 'account' }))
    throw e
  }
}

export async function resendLearningCode(form: FormData): Promise<void> {
  const email = normaliseEmail(String(form.get('email') ?? ''))
  const next = safeNext(String(form.get('next') ?? '')) || undefined
  if (!isEmail(email) || !codeDoorAllows(email)) back('door', email, next)
  if (!mailAllowed(email)) redirect(codeUrl(email, next, { error: 'allowlist' }))
  if (!canSend(email) || !canSendFrom(clientKey(await headers()))) redirect(codeUrl(email, next, { error: 'rate' }))
  await sendCode(email, next)
  redirect(codeUrl(email, next, { resent: '1' }))
}
