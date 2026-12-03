import type { Metadata } from 'next'
import React from 'react'

import { LiveChatSidebar } from '@/components/support/LiveChatSidebar.client'
import { sidebarConfig } from '@/lib/support/livechat-sidebar'

export const metadata: Metadata = { title: 'Sidebar' }

/* The agent sidebar (SupportParts S40; 14-live-chat.md §4, 09-portal-guide.md §4h): LiveChat's agent app frames this page in the
   chat's Details column. Everything after the first paint comes from the sidebar's API with the frame's pass. */
export default async function SidebarPage({ searchParams }: { searchParams: Promise<{ theme?: string }> }) {
  const sp = await searchParams
  const cfg = sidebarConfig()
  return <LiveChatSidebar clientId={cfg?.clientId ?? ''} theme={sp.theme === 'light' ? 'light' : sp.theme === 'dark' ? 'dark' : null} />
}
