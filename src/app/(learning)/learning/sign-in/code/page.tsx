import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { Field, Flash } from '@/components/learning/Parts'
import { isDeployed } from '@/lib/env'
import { LEARNING_DEVCODE_COOKIE, codeDoorOpen } from '@/lib/learning/code-door'
import { LEARNING } from '@/lib/learning/model'
import { safeNext } from '@/lib/learning/session'
import { mailConfigured } from '@/lib/support/mail'

import { resendLearningCode, verifyLearningCode } from '../actions'

export const metadata: Metadata = { title: 'Enter your code' }

const ERRORS: Record<string, string> = {
  invalid: 'That code is not right. Check it and try again.',
  expired: 'That code has expired or was already used. Request a new one.',
  locked: 'Too many wrong attempts. Request a new code.',
  rate: 'Too many codes requested. Wait a few minutes.',
  allowlist: 'This test system only sends codes to approved email addresses. Ask the portal team to add yours.',
  account: 'We could not sign you in. The address may have been taken off the test list since the code was sent.',
}

/* The test code door's second step (decision 11), on the partner verify page's pattern. Without SMTP on a host where the code may be
   shown (the partner door's rule), the code is on the page. Part of the door, so the proxy lets it through without a session. */
export default async function LearningCodePage({ searchParams }: { searchParams: Promise<{ email?: string; next?: string; error?: string; resent?: string }> }) {
  if (!codeDoorOpen()) notFound()
  const sp = await searchParams
  const email = sp.email ?? ''
  const next = safeNext(sp.next) || LEARNING
  const shown = !mailConfigured() && !isDeployed() ? ((await cookies()).get(LEARNING_DEVCODE_COOKIE)?.value ?? null) : null
  return (
    <section className="sheet ws g-paper">
      <div className="signin">
        <span className="label muted">Test accounts · check your email</span>
        <h1 className="h-util">Enter the six-digit code.</h1>
        <p>
          We sent it to <strong>{email}</strong>. It works for ten minutes.
        </p>
        {sp.resent === '1' && <Flash>A new code is on its way.</Flash>}
        {sp.error && <Flash kind="error">{ERRORS[sp.error] ?? 'Try again.'}</Flash>}
        {shown && (
          <Flash>
            Test system: no mail is sent from here, so the code is shown instead: <strong className="lid">{shown}</strong>
          </Flash>
        )}
        <form action={verifyLearningCode} className="form-grid">
          <input type="hidden" name="email" value={email} />
          <input type="hidden" name="next" value={next} />
          <div className="code-input span-2">
            <Field id="code" label="Code" required>
              <input id="code" name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" autoComplete="one-time-code" maxLength={7} required autoFocus placeholder="000000" />
            </Field>
          </div>
          <div className="form-actions span-2">
            <button className="btn btn-primary" type="submit">
              Continue →
            </button>
          </div>
        </form>
        <form action={resendLearningCode} className="actions">
          <input type="hidden" name="email" value={email} />
          <input type="hidden" name="next" value={next} />
          <button className="link-u textbtn" type="submit">
            Send a new code
          </button>
          <Link className="link-u" href={`${LEARNING}/sign-in`}>
            Use a different address
          </Link>
        </form>
      </div>
    </section>
  )
}
