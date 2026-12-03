'use client'

import Link from 'next/link'
import React, { useLayoutEffect, useRef } from 'react'

import type { Header } from '@/payload-types'
import { navHref } from '@/utilities/linkHref'

import { menuCubeSVG } from './menu-cube'

type Column = NonNullable<NonNullable<Header['navItems']>[number]['columns']>[number]
type Row = { key: string; label: string; href: string }

/**
 * The homepage menu's dropdown (2026-12-03, Navin: a normal dropdown instead of the 3D panel, each option with a 3D cube
 * identifying it, a pattern on hover): opens under its item, one list of rows, each the option's cube (menu-cube.ts) and
 * its name; a column with options is a group under its label and count, columns without options are rows of their own,
 * kept together, a rule above them. More than nine lines and it sets in two columns, more than sixteen in three; never
 * taller than the window (it scrolls). Kept inside the window: if it would cross the right
 * edge it moves left to clear it. Styles: home.css (`dd`).
 */
export function MenuDropdown({ id, columns }: { id: string; columns: Column[] }) {
  const groups: { label?: string; rows: Row[] }[] = []
  columns.forEach((col, c) => {
    const items = col.items ?? []
    if (items.length) {
      groups.push({
        label: col.label,
        rows: items.map((r, k) => ({ key: r.id ?? `${c}-${k}`, label: r.label, href: navHref(r) })),
      })
      return
    }
    const row = { key: col.id ?? `${c}`, label: col.label, href: navHref(col) }
    const last = groups[groups.length - 1]
    if (last && !last.label) last.rows.push(row)
    else groups.push({ rows: [row] })
  })
  const lines = groups.reduce((n, g) => n + g.rows.length + (g.label ? 1 : 0), 0)

  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const over = el.getBoundingClientRect().right - (document.documentElement.clientWidth - 16)
    if (over > 0) el.style.left = `${el.offsetLeft - over}px`
  }, [])

  return (
    <div className={`dd${lines > 9 ? ' is-wide' : ''}${lines > 16 ? ' is-wider' : ''}`} id={id} ref={ref}>
      {groups.map((g, k) => (
        <div className="dd-group" key={k}>
          {g.label && (
            <div className="label dd-label">
              <span>{g.label}</span>
              <span>{String(g.rows.length).padStart(2, '0')}</span>
            </div>
          )}
          {g.rows.map((r) => (
            <Link className="dd-row" href={r.href} key={r.key}>
              <span
                className="dd-cube"
                aria-hidden="true"
                // A drawing built from the option's own label (menu-cube.ts escapes it), no other input.
                dangerouslySetInnerHTML={{ __html: menuCubeSVG(r.label) }}
              />
              <span>{r.label}</span>
            </Link>
          ))}
        </div>
      ))}
    </div>
  )
}
