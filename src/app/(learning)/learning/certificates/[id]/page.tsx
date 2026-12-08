import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { LCertFacts, QrSvg } from '@/components/learning/Parts'
import { Pid } from '@/components/partner/Parts'
import { loadCertificateFor, MY_CERTIFICATES, verifyUrlFor } from '@/lib/learning/certificates'
import { courseHref } from '@/lib/learning/learn'
import { lCertState } from '@/lib/learning/model'
import { requireLearner } from '@/lib/learning/session'
import { getLearningSettings } from '@/lib/learning/settings'

export const metadata: Metadata = { title: 'Certificate' }

/* One certificate (section 10 P33's card): the number, the facts, the QR, the PDF. The holder's own; L&D may open any. */
export default async function CertificatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const me = await requireLearner(`${MY_CERTIFICATES}/${id}`)
  const c = await loadCertificateFor(me, id)
  if (!c) notFound()
  const settings = await getLearningSettings()
  const state = lCertState(c, settings.certificates.reminderDays)
  const verify = verifyUrlFor(c.number)
  return (
    <section className="sheet ws g-paper">
      <div className="ws-head">
        <div className="ws-head-main">
          <span className="label muted">
            <Link className="link-u" href={MY_CERTIFICATES}>
              Certificates
            </Link>{' '}
            · {c.courseTitle}
          </span>
          <h1 className="h-util">{c.courseTitle}.</h1>
        </div>
        <div className="ws-actions">
          <a className="btn btn-primary" href={`${MY_CERTIFICATES}/${c.id}/file`}>
            Download the PDF →
          </a>
          <a className="link-u" href={`${MY_CERTIFICATES}/${c.id}/file?inline=1`} target="_blank" rel="noopener">
            Open it
          </a>
          {state === 'expiring' || state === 'expired' || state === 'revoked' ? (
            <Link className="link-u" href={courseHref(c.courseId)}>
              Recertify
            </Link>
          ) : null}
        </div>
      </div>
      <div className="phome">
        <div>
          <div className="filed cert-card">
            <span className="ftab label">Certificate of completion</span>
            <div className="cert-card-body">
              <div className="cert-card-head">
                <Pid id={c.number} display />
              </div>
              <LCertFacts c={c} state={state} verifyUrl={verify} />
            </div>
          </div>
        </div>
        <aside className="ws-side">
          <div>
            <h2>Verify</h2>
            <QrSvg content={verify} title={`Verify ${c.number}`} />
            <p className="muted" style={{ margin: '12px 0 0', fontSize: 15 }}>
              The QR and the number lead to the verification page, which any K7 employee can open after signing in.
            </p>
          </div>
        </aside>
      </div>
    </section>
  )
}
