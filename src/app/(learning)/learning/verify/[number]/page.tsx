import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { CertStateTag } from '@/components/learning/Parts'
import { Pid } from '@/components/partner/Parts'
import { VERIFY, verifyCertificate } from '@/lib/learning/certificates'
import { requireLearner } from '@/lib/learning/session'
import { dmy } from '@/lib/support/format'

export const metadata: Metadata = { title: 'Certificate check' }

/* One number checked: genuine and its state today, the holder, the department, the course, the dates; nothing else (no score,
   no reason). A number that is not ours says so. */
export default async function VerifyPage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params
  await requireLearner(`${VERIFY}/${number}`)
  const v = await verifyCertificate(decodeURIComponent(number))
  return (
    <section className="sheet ws g-paper">
      <div className="ws-head">
        <div className="ws-head-main">
          <span className="label muted">
            <Link className="link-u" href={VERIFY}>
              Verify
            </Link>{' '}
            · {v ? v.number : decodeURIComponent(number)}
          </span>
          <h1 className="h-util">{v ? (v.state === 'valid' || v.state === 'expiring' ? 'Genuine and current.' : `Genuine, ${v.state}.`) : 'Not a K7 certificate.'}</h1>
          <p className="lede">{v ? 'This number was issued by K7 Learning.' : 'No employee certificate carries this number. Check it against the PDF; the characters 0, O, 1, I, L and U are never used.'}</p>
        </div>
      </div>
      {v ? (
        <div className="filed cert-card" style={{ maxWidth: 720 }}>
          <span className="ftab label">Certificate check</span>
          <div className="cert-card-body">
            <div className="cert-card-head">
              <Pid id={v.number} display />
              <CertStateTag state={v.state} big />
            </div>
            <dl className="meta-rows verify-facts">
              <dt>Holder</dt>
              <dd className="sans">{v.holder}</dd>
              <dt>Department</dt>
              <dd className="sans">{v.department || '—'}</dd>
              <dt>Course</dt>
              <dd className="sans">
                {v.course} <span className="muted">· v{v.version}</span>
              </dd>
              <dt>Issued</dt>
              <dd>{dmy(v.issuedAt)}</dd>
              <dt>Valid to</dt>
              <dd>{v.expiresAt ? dmy(v.expiresAt) : <span className="sans">No expiry</span>}</dd>
            </dl>
          </div>
        </div>
      ) : null}
    </section>
  )
}
