'use client'

import { useEffect, useRef, type CSSProperties } from 'react'

import { SPECS, TICK, type AsciiKind, type Spec } from './ascii'

const listeners = new Set<() => void>()
let clock: number | null = null
let ticks = 0 // the clock's own count: synced drawings take their step from it
function listen(fn: () => void) {
  listeners.add(fn)
  if (clock === null)
    clock = window.setInterval(() => {
      ticks++
      listeners.forEach((f) => f())
    }, TICK)
  return () => {
    listeners.delete(fn)
    if (!listeners.size && clock !== null) {
      window.clearInterval(clock)
      clock = null
    }
  }
}

/**
 * One ASCII drawing. The server draws its still frame; on screen (and unless the reader asked for reduced motion) it
 * steps on the shared clock, and off screen it rests. With `label` it is an image with that name; without, decoration.
 */
export function Ascii({
  kind,
  seed = 0,
  label,
  className,
}: {
  kind: AsciiKind
  seed?: number
  label?: string
  className?: string
}) {
  const ref = useRef<HTMLPreElement>(null)
  const spec: Spec = SPECS[kind]

  useEffect(() => {
    const el = ref.current
    const box = el?.parentElement
    if (!el || !box) return
    const moving = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let n = moving ? (spec.start ?? spec.still) : spec.still
    let w = spec.fit ? spec.fit(seed) : 0
    let t = 0
    const draw = () => {
      el.innerHTML = spec.frame(n, seed, w)
    }
    // A fitted drawing is as many characters wide as its column holds (a character is 0.6em of Plex Mono).
    let ro: ResizeObserver | null = null
    if (spec.fit && typeof ResizeObserver !== 'undefined') {
      const measure = () => {
        const chars = Math.floor(box.clientWidth / (parseFloat(getComputedStyle(el).fontSize) * 0.6))
        if (chars >= 12 && chars !== w) {
          w = chars
          draw()
        }
      }
      ro = new ResizeObserver(measure)
      ro.observe(box)
      measure()
    }
    if (spec.clientOnly) draw()
    if (!moving || spec.stillOnly) return () => ro?.disconnect()
    draw()
    const tick = () => {
      if (spec.sync) {
        const g = Math.floor(ticks / spec.every)
        if (g === n) return
        n = g
        draw()
        return
      }
      if (++t % spec.every) return
      n++
      draw()
    }
    let stop: (() => void) | null = null
    const run = (on: boolean) => {
      if (on && !stop) stop = listen(tick)
      if (!on && stop) {
        stop()
        stop = null
      }
    }
    let io: IntersectionObserver | null = null
    if (typeof IntersectionObserver === 'undefined') run(true)
    else {
      io = new IntersectionObserver(([e]) => run(e.isIntersecting), { threshold: 0.2 })
      io.observe(el)
    }
    return () => {
      io?.disconnect()
      ro?.disconnect()
      run(false)
    }
  }, [spec, seed])

  const style = spec.cols ? ({ '--w': spec.cols } as CSSProperties) : undefined
  return (
    <div
      className={`ss-ascii${spec.cols ? ' is-fluid' : ''}${className ? ` ${className}` : ''}`}
      style={style}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <pre
        ref={ref}
        aria-hidden="true"
        // Characters drawn from fixed data (ascii.ts), no outside input.
        dangerouslySetInnerHTML={{
          __html: spec.clientOnly ? '' : spec.frame(spec.still, seed, spec.fit ? spec.fit(seed) : 0),
        }}
      />
    </div>
  )
}

