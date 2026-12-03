import Link from 'next/link'
import React from 'react'

import { Icon, socialGlyph } from '@/components/k7/Icon'
import { Ascii } from './Ascii.client'
import { LiveChatButton } from '@/components/support/LiveChat.client'
import { siteLauncher } from '@/lib/support/livechat'
import { getCachedGlobal } from '@/utilities/getGlobals'
import { navHref } from '@/utilities/linkHref'

const Slash: React.FC = () => (
  <svg viewBox="0 0 48 73" aria-hidden="true">
    <polygon points="33.5,0 48,0 14.5,73 0,73" fill="#EC6A23" />
  </svg>
)

/* The homepage's footer: the artboard's (designs/home/Seventh-Sense-Landing.html) in place of SiteFooter, which layout.tsx leaves
   out on `/`. Its links are the Footer global's, the same ones SiteFooter shows elsewhere (Support, Research, the partner portal
   among them), one row per column; the legal line and the socials sit on the orange base, each network as the design
   system's own drawn glyph (Icon, social) in a small frame. The top row's action, where the artboard had Request Demo, is
   *Chat with us*: LiveChat loads only when it is pressed (docs/support-portal/14-live-chat.md), so the page still sets nothing for
   a visitor who does not ask; without live chat configured the row keeps the tagline alone. In the page's language (2026-12-03,
   Navin): typed rules between the rows, a `>` before each link, each heading's count in brackets, a 7 of seven cubes beside
   the rows (hatch.ts, sevenFrame), the wordmark filled with typed slashes, the networks as small shaded blocks.
   Styles: home.css (`ss-foot`, `ss-chat`). */
export async function HomeFooter() {
  const data = await getCachedGlobal('footer', 1)()
  const columns = (data?.columns ?? []).filter((c) => (c.links?.length ?? 0) > 0)
  const chat = siteLauncher()

  return (
    <footer className="ss-foot">
      <div className="m-wrap">
        <div className="ss-foot-top">
          <img src="/logos/k7-cybersecurity-logo-white.svg" alt="K7 CyberSecurity" />
          <div className="ss-foot-act">
            <span className="m-mono">Beyond the obvious · Answerable to you</span>
            {chat && (
              <LiveChatButton
                launcher={chat}
                label="Chat with us"
                className="m-btn ss-btn ss-btn-signal ss-btn-send"
                wrapClassName="ss-chat"
                hintClassName="ss-chat-hint m-mono"
                icon={
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="square" aria-hidden="true">
                    <path d="M4 12h14M13 6l6 6-6 6" />
                  </svg>
                }
              />
            )}
          </div>
        </div>
        <div className="ss-foot-grid">
          <div>
            {columns.map((col, i) => (
              <nav className="ss-foot-row" aria-labelledby={`ss-foot-${i}`} key={col.id ?? i}>
                <h2 className="m-d" id={`ss-foot-${i}`}>
                  <Slash />
                  {col.heading}
                  <span className="m-mono ss-foot-n" aria-hidden="true">
                    [{String(col.links?.length ?? 0).padStart(2, '0')}]
                  </span>
                </h2>
                <ul className="ss-foot-links">
                  {(col.links ?? []).map((l, j) => (
                    <li key={l.id ?? j}>
                      <Link href={navHref(l)}>{l.label}</Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
          <Ascii
            kind="seven"
            className="ss-foot-art"
            label="A 7 built of seven cubes, the last, ink with an orange top, dropping into its corner"
          />
        </div>
      </div>
      <div className="m-d ss-foot-mark" aria-hidden="true">
        <span className="m-out">Seventh</span>
        <Slash />
        <span className="m-out">Sense</span>
      </div>
      <div className="ss-foot-base">
        <div className="m-wrap m-mono">
          <span>{data?.legal}</span>
          <nav aria-label="Elsewhere">
            <span className="ss-socials">
              {(data?.socials ?? []).map((s, i) => {
                const glyph = socialGlyph(s.name)
                return (
                  <a className="ss-block ss-social" href={s.url} key={s.id ?? i} aria-label={s.name} title={s.name} rel="noopener noreferrer" target="_blank">
                    {glyph ? <Icon name={glyph} /> : s.code}
                  </a>
                )
              })}
            </span>
            <a href="#top">Back to top ^</a>
          </nav>
        </div>
      </div>
    </footer>
  )
}
