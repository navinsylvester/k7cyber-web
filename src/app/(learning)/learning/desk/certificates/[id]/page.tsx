import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { DeskNav } from '@/components/learning/DeskNav'
import { Field, Flash, LCertFacts, QrSvg } from '@/components/learning/Parts'
import { Pid } from '@/components/partner/Parts'
import { DESK_CERTIFICATES, loadCertificate, MY_CERTIFICATES, verifyUrlFor } from '@/lib/learning/certificates'
import { DESK, lCertState } from '@/lib/learning/model'
import { requireLearningRole } from '@/lib/learning/session'
import { getLearningSettings } from '@/lib/learning/settings'

import { revokeCertificateAction } from '../../actions'

export const metadata: Metadata = { title: 'Certificate · desk' }

/* One certificate for L&D: the facts, the PDF, revoke with a reason (the holder is told and the test opens again). */
export default async function DeskCertificate({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams])
  const me = await requireLearningRole(['learningAdmin', 'learningReporter'], `${DESK_CERTIFICATES}/${id}`)
  const c = await loadCertificate(id)
  if (!c) notFound()
  const settings = await getLearningSettings()
  const state = lCertState(c, settings.certificates.reminderDays)
  const verify = verifyUrlFor(c.number)
  return (
    <>
      <DeskNav active="certificates" roles={me.roles} />
      <section className="sheet ws g-paper">
        <div className="ws-head">
          <div className="ws-head-main">
            <span className="label muted">
              <Link className="link-u" href={DESK_CERTIFICATES}>
                Certificates
              </Link>{' '}
              ·{' '}
              <Link className="link-u" href={`${DESK}/people/${c.personId}`}>
                {c.personName}
              </Link>
            </span>
            <h1 className="h-util">{c.courseTitle}.</h1>
          </div>
          <div className="ws-actions">
            <a className="btn btn-line btn-sm" href={`${MY_CERTIFICATES}/${c.id}/file?inline=1`} target="_blank" rel="noopener">
              Open the PDF
            </a>
          </div>
        </div>
        {sp.ok && <Flash>{sp.ok}</Flash>}
        {sp.error && <Flash kind="error">{sp.error}</Flash>}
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
            {me.roles.includes('learningAdmin') && c.status !== 'revoked' ? (
              <div className="decide">
                <h2>Revoke</h2>
                <p className="muted" style={{ margin: '0 0 14px', fontSize: 15 }}>
                  The certificate stops verifying as current, the holder is told with your reason, and the course’s test opens again for them.
                </p>
                <form action={revokeCertificateAction} className="form-grid">
                  <input type="hidden" name="id" value={c.id} />
                  <Field id="reason" label="Reason" required span>
                    <textarea id="reason" name="reason" rows={3} required />
                  </Field>
                  <div className="form-actions span-2">
                    <button className="btn btn-primary" type="submit">
                      Revoke →
                    </button>
                  </div>
                </form>
              </div>
            ) : null}
            <div>
              <h2>Verify</h2>
              <QrSvg content={verify} title={`Verify ${c.number}`} />
            </div>
          </aside>
        </div>
      </section>
    </>
  )
}
