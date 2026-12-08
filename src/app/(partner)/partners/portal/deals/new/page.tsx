import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { DealForm } from '@/components/partner/DealForm.client'
import { Field, Flash } from '@/components/partner/Parts'
import { Crumbs } from '@/components/support/Parts'
import { listProducts, PARTNER_DEALS, registerGate } from '@/lib/partner/deals'
import { EMPTY_DEAL_INPUT } from '@/lib/partner/deals-model'
import { scopedOrg, waiverAskFacts } from '@/lib/partner/organisation'
import { mayAskWaiver } from '@/lib/partner/organisation-model'
import { requirePartner } from '@/lib/partner/session'
import { getPartnerSettings } from '@/lib/partner/settings'
import { dmy, dmyHm } from '@/lib/support/format'

import { registerDealAction, requestWaiverAction } from '../actions'

export const metadata: Metadata = { title: 'Register a deal' }

const dayFromToday = (n: number): string => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)

/* The registration (FR-DEAL-01 to 03): behind the gate of decision 8 (approved organisation, active Partner Admin or Sales user;
   the certificate once the switch is on), the form on the products of decision 19. While the certificate gate closes it, the
   Partner Admin or a Sales user asks the Channel Managers for a waiver here (tester round, 2026-12-07). */
export default async function NewDealPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams
  const me = await requirePartner(`${PARTNER_DEALS}/new`)
  const [blocked, products, settings, org] = await Promise.all([registerGate(me), listProducts({ activeOnly: true }), getPartnerSettings(), scopedOrg(me.scope)])
  const facts = org ? await waiverAskFacts(org, me.roles) : null
  const ask = org?.waiverRequest ?? null
  const canAsk = facts ? mayAskWaiver(facts) : false
  const showWaiver = Boolean(facts && (facts.gateCloses || ask || canAsk))
  return (
    <section className="sheet ws g-paper">
      <Crumbs items={[{ label: 'Deals', href: PARTNER_DEALS }, { label: 'Register' }]} />
      <div className="ws-head" style={{ marginTop: 16 }}>
        <div className="ws-head-main">
          <span className="label muted">Deal registration</span>
          <h1 className="h-util">Register a deal.</h1>
          <p className="lede">
            Tell K7 which end customer you are working with and what for. A Deal Desk Approver reviews it; once approved the deal is yours for {settings.deals.protectionDays} days and sales sees it in K7’s CRM.
          </p>
        </div>
      </div>
      {sp.ok && <Flash>{sp.ok}</Flash>}
      {blocked ? (
        <>
          <div className="flash is-error" role="alert">
            <i className="pixel" aria-hidden="true" />
            <p>{blocked}</p>
          </div>
          {showWaiver && (
            <div className="pending waiver-ask" id="waiver">
              <h2>
                <i className="pixel" aria-hidden="true" /> {ask ? 'Your waiver request is with K7' : 'Ask K7 for a certificate waiver'}
              </h2>
              {ask ? (
                <>
                  <p className="hint" style={{ margin: 0 }}>
                    {ask.byName || ask.byEmail} asked on {dmyHm(ask.at)}
                    {ask.until ? ` for a waiver until ${dmy(ask.until)}` : ''}. Reason: {ask.reason}
                  </p>
                  <p className="hint" style={{ margin: '8px 0 0' }}>
                    A Channel Manager grants it with a date or declines it with a reason; you are emailed either way.
                  </p>
                </>
              ) : canAsk ? (
                <>
                  <p className="hint" style={{ margin: '0 0 16px' }}>
                    A waiver lets your organisation register deals until a date, before it holds a partner certificate. The Channel Managers decide; tell them why and, if you can, until when. Meanwhile your colleagues can work towards the certificate on{' '}
                    <Link className="link-u" href="/partners/portal/training">
                      Training
                    </Link>
                    .
                  </p>
                  {sp.error && <Flash kind="error">{sp.error}</Flash>}
                  <form action={requestWaiverAction} className="form-grid" style={{ gap: 16 }}>
                    <Field id="w-until" label="Until" hint="Optional: the date you need it to.">
                      <input id="w-until" name="until" type="date" min={dayFromToday(1)} />
                    </Field>
                    <Field id="w-reason" label="Why you need to register before certification" required span>
                      <textarea id="w-reason" name="reason" rows={3} required minLength={3} placeholder="For example: a tender closes on 20 December; our Sales users take the course in January." />
                    </Field>
                    <div className="form-actions span-2">
                      <button className="btn btn-primary" type="submit">
                        Ask for the waiver →
                      </button>
                    </div>
                  </form>
                </>
              ) : (
                <p className="hint" style={{ margin: 0 }}>
                  A Partner Admin or a Sales user of your organisation asks for a waiver here.
                </p>
              )}
            </div>
          )}
        </>
      ) : products.length === 0 ? (
        <div className="flash is-error" role="alert">
          <i className="pixel" aria-hidden="true" />
          <p>No product is on offer yet; K7 has not published the catalogue. Try again later or write to your Channel Manager.</p>
        </div>
      ) : (
        <DealForm action={registerDealAction} initial={{ n: 0, input: EMPTY_DEAL_INPUT, errors: {} }} products={products} orgType={me.org.type} submitLabel="Register the deal →" cancelHref={PARTNER_DEALS} />
      )}
      <p className="hint" style={{ marginTop: 32 }}>
        What happens next: K7 checks the registration against other partners’ live deals for the same customer (you are told only whether a conflict was found), then approves, asks for more information or rejects it. You are emailed at every step.{' '}
        <Link className="link-u" href={PARTNER_DEALS}>
          Your deals
        </Link>
      </p>
    </section>
  )
}
