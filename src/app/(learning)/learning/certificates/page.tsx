import type { Metadata } from 'next'
import React from 'react'

import { LCertLedger } from '@/components/learning/Parts'
import { certHref, certificatesOf, MY_CERTIFICATES } from '@/lib/learning/certificates'
import { lCertState } from '@/lib/learning/model'
import { requireLearner } from '@/lib/learning/session'
import { getLearningSettings } from '@/lib/learning/settings'

export const metadata: Metadata = { title: 'Certificates' }

/* The person's certificates (decision 4): every one they hold, current first. */
export default async function MyCertificatesPage() {
  const me = await requireLearner(MY_CERTIFICATES)
  const [certs, settings] = await Promise.all([certificatesOf(me.person.id), getLearningSettings()])
  const rows = certs.map((c) => ({ c, state: lCertState(c, settings.certificates.reminderDays) }))
  const order = { expiring: 0, valid: 1, expired: 2, revoked: 3, superseded: 4 }
  rows.sort((a, b) => order[a.state] - order[b.state] || (b.c.issuedAt ?? '').localeCompare(a.c.issuedAt ?? ''))
  return (
    <section className="sheet ws g-paper">
      <div className="ws-head">
        <div className="ws-head-main">
          <span className="label muted">K7 Learning · certificates</span>
          <h1 className="h-util">Your certificates.</h1>
          <p className="lede">A certifying course issues a certificate when you pass its test (or complete it, when it has none): a PDF with a number and a QR that K7 staff can verify. One that expires is told to you {settings.certificates.reminderDays.join(' and ')} days before, and the course’s test opens again to renew it.</p>
        </div>
      </div>
      <LCertLedger rows={rows} href={certHref} label="Certificates" empty="No certificate yet. Courses marked “certificate” in the catalogue issue one." />
    </section>
  )
}
