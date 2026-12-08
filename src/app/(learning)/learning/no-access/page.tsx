import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { LEARNING } from '@/lib/learning/model'
import { requireLearner } from '@/lib/learning/session'

export const metadata: Metadata = { title: 'No access' }

/* Where a page sends someone without the role it needs: the desk is L&D's (by work email in the learning settings), the team
   page a manager's (someone whose address is another person's manager in the directory). */
export default async function NoAccessPage({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const sp = await searchParams
  await requireLearner(LEARNING)
  return (
    <section className="sheet ws g-paper">
      <div className="ws-head">
        <div className="ws-head-main">
          <span className="label muted">K7 Learning</span>
          <h1 className="h-util">{sp.team ? 'No team here.' : 'This is L&D’s desk.'}</h1>
          <p className="lede">
            {sp.team
              ? 'The team page shows the people who report to you. Nobody in the directory names you as their manager yet; L&D fills managers from the HR export.'
              : 'The learning desk opens to the people L&D lists in the learning settings, as Learning admins or Learning reporters. Ask L&D if you need it.'}
          </p>
        </div>
        <div className="ws-actions">
          <Link className="btn btn-primary" href={LEARNING}>
            Your learning →
          </Link>
        </div>
      </div>
    </section>
  )
}
