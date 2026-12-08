import type { Metadata } from 'next'
import { Archivo, IBM_Plex_Mono } from 'next/font/google'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { LearningHeader } from '@/components/learning/Header'
import { learningPortalEnabled } from '@/lib/learning/settings'
import { Providers } from '@/providers'
import { InitTheme } from '@/providers/Theme/InitTheme'
import { defaultTheme } from '@/providers/Theme/shared'
import { cn } from '@/utilities/ui'

import '../(frontend)/globals.css'
import '../(portal)/portal.css'
import '../(partner)/partner.css'
import './learning.css'

/* The employee learning portal's root layout (docs/learning-portal/01-build-plan.md decision 10): the site chrome without the
   marketing footer, never indexed, rendered per request because every page depends on who is signed in. It stands on section
   09 (portal.css) for the chrome, forms and ledgers, section 10 (partner.css) for the training parts it shares with the partner
   portal (P29–P33), and adds section 11 (learning.css). Off in production unless LEARNING_PORTAL_ENABLED=1. */

export const dynamic = 'force-dynamic'

const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], style: ['normal', 'italic'], variable: '--font-archivo', display: 'swap' })
const plexMono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-plex-mono', display: 'swap' })

export const metadata: Metadata = {
  title: { default: 'K7 Learning', template: '%s | K7 Learning' },
  robots: { index: false, follow: false },
}

export default function LearningLayout({ children }: { children: React.ReactNode }) {
  if (!learningPortalEnabled()) notFound()
  return (
    <html className={cn(archivo.variable, plexMono.variable)} data-theme={defaultTheme} lang="en" suppressHydrationWarning>
      <head>
        <InitTheme />
        <link href="/favicon.ico" rel="icon" sizes="32x32" />
        <link href="/favicon.svg" rel="icon" type="image/svg+xml" />
      </head>
      <body>
        <Providers>
          <div className="page">
            <LearningHeader />
            <main className="portal-main" id="main">
              {children}
            </main>
            <footer className="site-footer g-paper" style={{ paddingTop: 28 }}>
              <div className="footer-base" style={{ marginTop: 0 }}>
                <span className="label">K7 Learning · Learning &amp; Development, K7 Computing · for K7 employees</span>
                <span className="label">
                  <Link href="/learning/verify">Verify a certificate</Link> · <Link href="/">k7cybersecurity.com</Link>
                </span>
              </div>
            </footer>
          </div>
        </Providers>
      </body>
    </html>
  )
}
