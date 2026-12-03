import Link from 'next/link'
import React from 'react'

import { inboxCount, liveChatConfig } from '@/lib/support/livechat'
import { sessionIsManager } from '@/lib/support/session'

export type WsSection = 'home' | 'cases' | 'chats' | 'queues' | 'customers' | 'kb' | 'products' | 'product' | 'rfe' | 'dashboards' | 'search' | 'manage' | 'notifications'

export const WS = '/support/workspace'

const SECTIONS: { key: WsSection; label: string; href: string }[] = [
  { key: 'home', label: 'Home', href: WS },
  { key: 'cases', label: 'Cases', href: `${WS}/cases` },
  { key: 'queues', label: 'Queues', href: `${WS}/queues` },
  { key: 'customers', label: 'Customers', href: `${WS}/customers` },
  { key: 'dashboards', label: 'Dashboards', href: `${WS}/dashboards/active-cases` },
  { key: 'kb', label: 'Knowledge', href: `${WS}/kb` },
  { key: 'products', label: 'Products', href: `${WS}/products` },
  { key: 'product', label: 'Product desk', href: `${WS}/product` },
]

const MANAGE_SECTION: { key: WsSection; label: string; href: string } = { key: 'manage', label: 'Manage', href: `${WS}/manage` }

/* The workspace strip under the header: the sitemap of the mobile app as research-style tabs, and the quick search.
   Managers (09-portal-guide.md §4c) get one more tab. */
export const WorkspaceBar = async ({ active, ground = 'paper', q }: { active: WsSection; ground?: 'paper' | 'panel'; q?: string }) => {
  const manager = active === 'manage' || (await sessionIsManager())
  // Live chat (§4h): a Chats tab after Cases while a licence is configured, with the inbox's count when something waits.
  const chats = liveChatConfig() ? await inboxCount().catch(() => 0) : null
  const base = chats === null ? SECTIONS : [SECTIONS[0]!, SECTIONS[1]!, { key: 'chats' as const, label: 'Chats', href: `${WS}/chats`, count: chats }, ...SECTIONS.slice(2)]
  const sections: { key: WsSection; label: string; href: string; count?: number }[] = manager ? [...base, MANAGE_SECTION] : base
  return (
  <div className="wsbar g-paper">
    <div className="wsbar-in">
      <nav className="rtabs" aria-label="Workspace">
        {sections.map((s) => (
          <Link className={`rtab label on-${ground}`} href={s.href} key={s.key} {...(s.key === active ? { 'aria-current': 'page' as const } : {})}>
            <span className="pixel" aria-hidden="true" />
            {s.label}
            {s.count ? <span className="rtab-n">{String(s.count).padStart(2, '0')}</span> : null}
          </Link>
        ))}
      </nav>
      <form className="wssearch" action={`${WS}/search`} method="get" role="search">
        <label className="sr-only" htmlFor="ws-q">
          Search cases, customers and articles
        </label>
        <span className="control">
          <input id="ws-q" name="q" type="search" placeholder="Case number, title, customer or email" defaultValue={q} autoComplete="off" />
          <button type="submit" aria-label="Search">
            →
          </button>
        </span>
      </form>
    </div>
  </div>
)
}
