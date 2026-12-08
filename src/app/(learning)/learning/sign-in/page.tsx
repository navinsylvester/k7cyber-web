import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import React from 'react'

import { Flash } from '@/components/learning/Parts'
import { devAgentDoorEnabled } from '@/lib/dataverse/auth'
import { LEARNING } from '@/lib/learning/model'
import { safeNext, sessionKind, tryLearner } from '@/lib/learning/session'

import { learningSignIn } from './actions'

export const metadata: Metadata = { title: 'Sign in' }

const ERRORS: Record<string, string> = {
  left: 'Your record says you have left K7, so K7 Learning is closed to this account. If that is wrong, ask L&D to correct it.',
  kind: 'You are signed in with a partner or customer account. K7 Learning is for K7 employees: sign in with your K7 Microsoft account, which ends the other session.',
  dev: 'The development sign-in is off.',
  probe: 'The development sign-in could not read the probe user (scripts/.token_cache.json).',
}

/* The door (decision 5): one button, the K7 Microsoft account. A usable session goes straight on; a partner or customer session
   stays here with the reason, since the portal would send it back. */
export default async function LearningSignInPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams
  const next = safeNext(sp.next) || LEARNING
  const kind = await sessionKind()
  if (kind === 'agent' && !sp.error && (await tryLearner())) redirect(next)
  const error = sp.error ? (ERRORS[sp.error] ?? 'The sign-in did not complete. Try again.') : kind === 'other' ? ERRORS.kind : ''
  return (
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
  )
}
