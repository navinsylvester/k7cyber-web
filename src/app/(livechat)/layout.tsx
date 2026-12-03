import type { Metadata } from 'next'
import { Archivo, IBM_Plex_Mono } from 'next/font/google'
import React from 'react'

import { defaultTheme } from '@/providers/Theme/shared'
import { cn } from '@/utilities/ui'

import '../(frontend)/globals.css'
import '../(portal)/portal.css'

/* The LiveChat sidebar's own root layout (09-portal-guide.md §4h): the portal's fonts and parts (design-system section 09) with no
   site chrome, because LiveChat's agent app frames the page in a narrow column. The theme follows the agent app (the page sets
   it from LiveChat's `theme`), not the portal's stored choice. */

export const dynamic = 'force-dynamic'

const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], style: ['normal', 'italic'], variable: '--font-archivo', display: 'swap' })
const plexMono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-plex-mono', display: 'swap' })

export const metadata: Metadata = {
  title: { default: 'K7 Support in LiveChat', template: '%s | K7 Support' },
  robots: { index: false, follow: false },
}

export default function LiveChatLayout({ children }: { children: React.ReactNode }) {
  return (
    <html className={cn(archivo.variable, plexMono.variable)} data-theme={defaultTheme} lang="en" suppressHydrationWarning>
      <body className="lcs-body g-paper">{children}</body>
    </html>
  )
}
