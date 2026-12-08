'use server'

import { AuthError } from 'next-auth'
import { redirect } from 'next/navigation'

import { signIn } from '@/auth'
import { devAgentDoorEnabled } from '@/lib/dataverse/auth'
import { LEARNING } from '@/lib/learning/model'
import { safeNext } from '@/lib/learning/session'

/* The learning door (decision 5): Microsoft for every K7 employee; the probe user in development when SUPPORT_DEV_AGENT=probe. */
export async function learningSignIn(form: FormData): Promise<void> {
  const next = safeNext(String(form.get('next') ?? '')) || LEARNING
  const provider = String(form.get('provider') ?? 'microsoft-entra-id')
  if (provider === 'dev-agent') {
    if (!devAgentDoorEnabled()) redirect(`${LEARNING}/sign-in?error=dev`)
    try {
      await signIn('dev-agent', { redirectTo: next })
    } catch (e) {
      if (e instanceof AuthError) redirect(`${LEARNING}/sign-in?error=probe`)
      throw e
    }
  }
  await signIn('microsoft-entra-id', { redirectTo: next })
}
