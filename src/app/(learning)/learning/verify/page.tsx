import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import React from 'react'

import { Field, Flash } from '@/components/learning/Parts'
import { VERIFY } from '@/lib/learning/certificates'
import { parseLCertNumber } from '@/lib/learning/model'
import { requireLearner } from '@/lib/learning/session'

export const metadata: Metadata = { title: 'Verify a certificate' }

/* The verification door: a number typed or scanned, normalised, then its page. For signed-in K7 staff (decision 4). */
export default async function VerifyDoor({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  const sp = await searchParams
  await requireLearner(VERIFY)
  if (sp.n) {
    const n = parseLCertNumber(sp.n)
    if (n) redirect(`${VERIFY}/${n}`)
  }
  return (
    <section className="sheet ws g-paper">
      <div className="ws-head">
        <div className="ws-head-main">
          <span className="label muted">K7 Learning · verify</span>
          <h1 className="h-util">Verify a certificate.</h1>
          <p className="lede">Type the number from an employee certificate (K7L- and six characters) to see whether it is genuine and current.</p>
        </div>
      </div>
      {sp.n ? <Flash kind="error">“{sp.n}” is not a certificate number. It reads K7L- and six letters and digits.</Flash> : null}
      <form className="form-grid" action={VERIFY} method="get" style={{ maxWidth: 520 }}>
        <Field label="Certificate number" id="n">
          <input id="n" name="n" type="text" placeholder="K7L-7KQ2MX" autoComplete="off" required defaultValue={sp.n ?? ''} />
        </Field>
        <div className="form-actions span-2">
          <button className="btn btn-primary" type="submit">
            Verify →
          </button>
        </div>
      </form>
    </section>
  )
}
