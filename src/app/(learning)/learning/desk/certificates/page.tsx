import type { Metadata } from 'next'
import React from 'react'

import { DeskNav } from '@/components/learning/DeskNav'
import { Counter, Flash, LCertLedger } from '@/components/learning/Parts'
import { certificateLedger, DESK_CERTIFICATES, type CertView } from '@/lib/learning/certificates'
import { requireLearningRole } from '@/lib/learning/session'
import { getLearningSettings } from '@/lib/learning/settings'

import { runSweepAction } from '../actions'

export const metadata: Metadata = { title: 'Certificates · desk' }

const VIEWS: { key: CertView; label: string }[] = [
  { key: 'current', label: 'Current' },
  { key: 'expiring', label: 'Expiring soon' },
  { key: 'expired', label: 'Expired or replaced' },
  { key: 'revoked', label: 'Revoked' },
  { key: 'all', label: 'All' },
]

/* Every employee certificate by view; one opens to revoke. The sweep expires and reminds. */
export default async function DeskCertificates({ searchParams }: { searchParams: Promise<{ view?: string; ok?: string; error?: string }> }) {
  const sp = await searchParams
  const me = await requireLearningRole(['learningAdmin'], DESK_CERTIFICATES)
  const view = (VIEWS.find((v) => v.key === sp.view)?.key ?? 'current') as CertView
  const [rows, all, settings] = await Promise.all([certificateLedger(view), certificateLedger('all'), getLearningSettings()])
  const n = (s: string) => all.filter((r) => r.state === s).length
  return (
    <>
      <DeskNav active="certificates" roles={me.roles} />
      <section className="sheet ws g-paper">
        <div className="ws-head">
          <div className="ws-head-main">
            <span className="label muted">Learning desk · certificates</span>
            <h1 className="h-util">Certificates.</h1>
            <p className="lede">Issued by the portal when someone passes (or completes) a certifying course, valid for the course’s months or the setting’s {settings.certificates.validityMonths}, with reminders {settings.certificates.reminderDays.join(' and ')} days before expiry. Open one to revoke it.</p>
          </div>
          <div className="ws-actions">
            <form action={runSweepAction}>
              <input type="hidden" name="back" value={DESK_CERTIFICATES} />
              <button className="btn btn-line btn-sm" type="submit">
                Run the sweep
              </button>
            </form>
          </div>
        </div>
        {sp.ok && <Flash>{sp.ok}</Flash>}
        {sp.error && <Flash kind="error">{sp.error}</Flash>}
        <div className="kpis" style={{ marginBottom: 'clamp(32px, 4cqw, 48px)' }}>
          <Counter label="Valid" n={n('valid')} href={`${DESK_CERTIFICATES}?view=current`} />
          <Counter label="Expiring soon" n={n('expiring')} href={`${DESK_CERTIFICATES}?view=expiring`} signal />
          <Counter label="Expired" n={n('expired')} href={`${DESK_CERTIFICATES}?view=expired`} />
          <Counter label="Revoked" n={n('revoked')} href={`${DESK_CERTIFICATES}?view=revoked`} />
        </div>
        <form className="views" action={DESK_CERTIFICATES} method="get">
          <div className="seg-choice" role="group" aria-label="View">
            {VIEWS.map((v) => (
              <label key={v.key}>
                <input type="radio" name="view" value={v.key} defaultChecked={view === v.key} />
                {v.label}
              </label>
            ))}
          </div>
          <button className="btn btn-line btn-sm" type="submit">
            Show
          </button>
        </form>
        <LCertLedger rows={rows} href={(c) => `${DESK_CERTIFICATES}/${c.id}`} label={VIEWS.find((v) => v.key === view)!.label} who empty="Nothing in this view." />
      </section>
    </>
  )
}
