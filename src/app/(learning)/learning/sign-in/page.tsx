import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import React from 'react'

import { Field, Flash } from '@/components/learning/Parts'
import { devAgentDoorEnabled } from '@/lib/dataverse/auth'
import { codeDoorOpen } from '@/lib/learning/code-door'
import { LEARNING } from '@/lib/learning/model'
import { safeNext, sessionKind, tryLearner } from '@/lib/learning/session'

import { learningSignIn, requestLearningCode } from './actions'

export const metadata: Metadata = { title: 'Sign in' }

const ERRORS: Record<string, string> = {
  left: 'Your record says you have left K7, so K7 Learning is closed to this account. If that is wrong, ask L&D to correct it.',
  kind: 'You are signed in with a partner or customer account. K7 Learning is for K7 employees: sign in with your K7 Microsoft account, which ends the other session.',
  dev: 'The development sign-in is off.',
  probe: 'The development sign-in could not read the probe user (scripts/.token_cache.json).',
  door: 'That address is not on this test system’s list of test accounts. K7 employees sign in with Microsoft above.',
  email: 'That does not look like an email address.',
  allowlist: 'This test system only sends codes to approved email addresses. Ask the portal team to add yours.',
  rate: 'Too many codes requested. Wait a few minutes and try again.',
}

/* The door (decision 5): one button, the K7 Microsoft account. A usable session goes straight on; a partner or customer session
   stays here with the reason, since the portal would send it back. While the test code door is open (decision 11), a second panel
   takes a listed test address and sends it a code; an error from that door is shown in its own panel. */
export default async function LearningSignInPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; door?: string; email?: string }> }) {
  const sp = await searchParams
  const next = safeNext(sp.next) || LEARNING
  const kind = await sessionKind()
  if (kind === 'agent' && !sp.error && (await tryLearner())) redirect(next)
  const message = sp.error ? (ERRORS[sp.error] ?? 'The sign-in did not complete. Try again.') : kind === 'other' ? ERRORS.kind : ''
  const codeDoor = codeDoorOpen()
  const codeError = codeDoor && sp.door === 'code' ? message : ''
  const error = codeError ? '' : message
  return (
    <>
    <section className="sheet help-hero g-panel" aria-labelledby="signin-h">
      <div className="hero-meta label">
        <span>K7 Learning · for K7 employees</span>
        <span>Sales · support · engineering · the Lab · everyone</span>
      </div>
      <h1 id="signin-h" className="h-page">
        Learn what K7 needs you to know.
      </h1>
      <p className="body-l" style={{ maxWidth: '54ch', marginTop: 'clamp(16px, 2cqw, 24px)' }}>
        Courses for your department, the training assigned to you with its due date, tests and certificates. Sign in with your K7 Microsoft account; nobody needs to set you up.
      </p>
      {error ? (
        <div style={{ marginTop: 24, maxWidth: '64ch' }}>
          <Flash kind="error">{error}</Flash>
        </div>
      ) : null}
      <form action={learningSignIn} className="actions" style={{ marginTop: 'clamp(24px, 3cqw, 40px)' }}>
        <input type="hidden" name="next" value={next} />
        <button className="btn btn-primary" type="submit" name="provider" value="microsoft-entra-id">
          Sign in with Microsoft →
        </button>
        {devAgentDoorEnabled() && (
          <button className="btn btn-line" type="submit" name="provider" value="dev-agent" title="Uses scripts/.token_cache.json (development only)">
            Probe user (development)
          </button>
        )}
      </form>
    </section>
    {codeDoor && (
      <section className="sheet ws g-paper" aria-labelledby="code-h">
        <div className="signin">
          <span className="label muted">Test accounts · this test system only</span>
          <h2 id="code-h" className="h-util" style={{ fontSize: 'clamp(26px, 3cqw, 40px)' }}>
            Sign in with a code.
          </h2>
          <p>For the test accounts on this system’s list, and for testers without a K7 Microsoft account. We send a six-digit code to the address; it works for ten minutes.</p>
          {codeError && <Flash kind="error">{codeError}</Flash>}
          <form action={requestLearningCode} className="form-grid">
            <input type="hidden" name="next" value={next} />
            <Field id="email" label="Test account email" required span>
              <input id="email" name="email" type="email" inputMode="email" autoComplete="email" placeholder="lp-test-…@k7computing.com" required defaultValue={sp.email ?? ''} autoFocus={!!codeError} />
            </Field>
            <div className="form-actions span-2">
              <button className="btn btn-line" type="submit">
                Send me a code →
              </button>
            </div>
          </form>
        </div>
      </section>
    )}
    </>
  )
}
