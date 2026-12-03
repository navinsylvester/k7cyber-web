'use client'

import React, { useState } from 'react'

import { EnquiryLink } from './EnquiryLink.client'
import { switchSVG } from './hatch'

/**
 * 04 · Modules as a working picker (2026-12-03, Navin: the sections had no calls to action): each add-on is a switch the
 * visitor turns on or off (a button, `aria-pressed`), its cube travelling along the slab in one middle step and turning the
 * puzzle's solid cube when on (hatch.ts, switchSVG; at once under reduced motion). The foot counts the setup and *Ask about
 * this setup* opens the enquiry form with the core and the chosen add-ons written in. `core` is the core block, drawn by
 * the page.
 */
export function ModulePicker({
  core,
  coreCodes,
  addons,
  arrow,
}: {
  core: React.ReactNode
  coreCodes: string[]
  addons: string[]
  arrow: React.ReactNode
}) {
  const [on, setOn] = useState<boolean[]>(() => addons.map(() => false))
  const [moving, setMoving] = useState<number[]>([])

  const toggle = (i: number) => {
    setOn((o) => o.map((v, k) => (k === i ? !v : v)))
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    setMoving((m) => [...m, i])
    window.setTimeout(() => setMoving((m) => m.filter((k) => k !== i)), 120)
  }

  const chosen = addons.filter((_, i) => on[i])
  const note =
    `I'd like to talk about K7 Seventh Sense: core (${coreCodes.join(', ')})` +
    (chosen.length ? ` with ${chosen.join(', ')}.` : ', no add-ons yet.')

  return (
    <>
      <div className="ss-mods">
        {core}
        <div className="ss-addons">
          <div className="m-mono ss-mods-head">
            <span>Add-ons · switch on what you need</span>
            <span>
              {chosen.length}/{addons.length}
            </span>
          </div>
          <div className="ss-addon-list" role="group" aria-label="Add-ons">
            {addons.map((a, i) => (
              <button
                type="button"
                className="ss-addon"
                aria-pressed={on[i]}
                onClick={() => toggle(i)}
                key={a}
              >
                <span className="m-d">{a}</span>
                <span
                  className="ss-switch"
                  aria-hidden="true"
                  // A drawing built from fixed shapes (hatch.ts), no outside input.
                  dangerouslySetInnerHTML={{ __html: switchSVG(moving.includes(i) ? 1 : on[i] ? 2 : 0, i) }}
                />
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="ss-mods-foot">
        <span className="m-mono" aria-live="polite">
          {coreCodes.length} core + {chosen.length} add-on{chosen.length === 1 ? '' : 's'} · one console
        </span>
        <EnquiryLink topic="Platform" note={note} className="m-btn ss-btn ss-btn-signal">
          Ask about this setup
          {arrow}
        </EnquiryLink>
      </div>
    </>
  )
}
