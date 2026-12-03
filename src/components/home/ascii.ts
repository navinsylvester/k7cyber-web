/**
 * Lego + ASCII: the landing page's moving drawings, made of monospace characters that move a whole character at a time
 * on one clock (Ascii.client.tsx). Each drawing is a pure function of its step, so the server draws the same still frame
 * the client starts from, and reduced motion keeps that frame. Studs (`o`) are the lego; orange marks what matters.
 * Tones: none (the text colour), `d` dim, `o` orange. The globe (globe-ascii.ts) is drawn the same way.
 */

import { dotGlobeSVG } from './globe-ascii'
import {
  BOND_STEPS,
  PUZZLE_STILL,
  RACK,
  RACK_VERDICT,
  SEVEN_STEPS,
  bondFrame,
  puzzleFrame,
  rackFrame,
  rackStageAt,
  sevenFrame,
  switchCubeFrame,
  towerFrame,
  transmissionFrame,
} from './hatch'

type Tone = 'd' | 'o' | 'p' | null

export class Canvas {
  readonly ch: string[]
  readonly tone: Tone[]
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.ch = new Array(w * h).fill(' ')
    this.tone = new Array(w * h).fill(null)
  }
  put(x: number, y: number, c: string, t: Tone = null) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return
    this.ch[y * this.w + x] = c
    this.tone[y * this.w + x] = t
  }
  text(x: number, y: number, s: string, t: Tone = null) {
    for (let i = 0; i < s.length; i++) this.put(x + i, y, s[i]!, t)
  }
  html() {
    const esc = (c: string) => (c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '&' ? '&amp;' : c)
    const lines: string[] = []
    for (let y = 0; y < this.h; y++) {
      let out = ''
      let run = ''
      let tone: Tone = null
      const flush = () => {
        if (run) out += tone ? `<span class="a-${tone}">${run}</span>` : run
        run = ''
      }
      for (let x = 0; x < this.w; x++) {
        const t = this.tone[y * this.w + x]!
        if (t !== tone) {
          flush()
          tone = t
        }
        run += esc(this.ch[y * this.w + x]!)
      }
      flush()
      lines.push(out)
    }
    return lines.join('\n')
  }
}

/** A deterministic 0–1 hash of two integers, the same on every engine (so the server's frame is the client's). */
export function hash(a: number, b: number) {
  let x = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0
  x = Math.imul(x ^ (x >>> 13), 1274126177)
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

const mod = (n: number, m: number) => ((n % m) + m) % m




/* ---------- Seams ---------- */

const LONG = 320 // a seam's characters; the strip clips what the width does not show

/** The hatch under the puzzle: slashes at the 7's lean, two rows, stepping right. */
export function marchFrame(n: number) {
  const c = new Canvas(LONG, 2)
  for (let y = 0; y < 2; y++) for (let x = 0; x < LONG; x++) if (mod(x - n + y, 4) === 0) c.put(x, y, '/', 'd')
  return c.html()
}

/** The wire above K7 Labs: an orange stud running a dim line, and a stream of dashes beneath. */
export function wireFrame(n: number) {
  const c = new Canvas(LONG, 2)
  const at = mod(n, 72)
  for (let x = 0; x < LONG; x++) {
    c.put(x, 0, mod(x, 72) === at ? 'o' : '-', mod(x, 72) === at ? 'o' : 'd')
    if (mod(x - n * 2, 6) < 2) c.put(x, 1, '-', 'd')
  }
  return c.html()
}

/* ---------- 02 · How it works: the rack's legend ---------- */

/**
 * A layer's marker in the rack's legend (`seed` 0 the sources, 1–3 the stages, 4 the verdict): `>` lit orange while its
 * layer stands on the rack (hatch.ts, RACK), dim otherwise; the rack's drawing reads the same step, so they keep time.
 */
export function rackMarkFrame(n: number, seed: number) {
  const p = n < 0 ? -1 : mod(n, RACK.period)
  const on =
    seed === 0
      ? p >= 0 && p < RACK.slide[0]!
      : seed === 4
        ? p >= RACK_VERDICT && p < RACK.lift
        : p >= rackStageAt(seed - 1) && p < RACK_VERDICT
  const c = new Canvas(1, 1)
  c.put(0, 0, '>', on ? 'o' : 'd')
  return c.html()
}

/* ---------- The register ---------- */

export const TICK = 60 // ms: the page's one clock

/**
 * Every moving drawing on the landing page but the globe, by name. `every` is how many ticks of the shared clock make one
 * step; `still` the step the server draws (and reduced motion keeps); `start` the step the motion starts from; `cols`
 * makes the drawing fluid, its characters sized so `cols` of them fill the column; `fit` makes it as many characters wide
 * as its column holds at its own size (the server draws `fit(seed)`, the client measures and redraws).
 */
export type Spec = {
  every: number
  still: number
  start?: number
  cols?: number
  fit?: (seed: number) => number
  /** Drawn still always: measured to fit, never stepped. */
  stillOnly?: boolean
  /** Drawn in the browser only (the server leaves it empty): a large still drawing kept out of the HTML. */
  clientOnly?: boolean
  /** Stepped by the clock's own count, not its own, so drawings that share a cycle stay in time. */
  sync?: boolean
  frame: (n: number, seed: number, w: number) => string
}
export const SPECS = {
  cubes: { every: 2, still: PUZZLE_STILL(), start: 0, frame: (n) => puzzleFrame(n) },
  tower: { every: 5, still: 0, frame: (n, s) => towerFrame(n, s) },
  march: { every: 3, still: 0, frame: (n) => marchFrame(n) },
  wire: { every: 2, still: 0, frame: (n) => wireFrame(n) },
  band: { every: 1, still: 0, stillOnly: true, fit: () => 34, frame: (_n, s, w) => bandFrame(s, w) },
  dotglobe: { every: 1, still: 0, stillOnly: true, clientOnly: true, frame: () => dotGlobeSVG() },
  bond: { every: 3, still: BOND_STEPS, start: 0, frame: (n) => bondFrame(n) },
  rack: { every: 3, still: RACK_VERDICT + 4, start: 0, sync: true, frame: (n) => rackFrame(mod(n, RACK.period)) },
  rackmark: { every: 3, still: -1, start: 0, sync: true, frame: (n, s) => rackMarkFrame(n, s) },
  switch: { every: 1, still: 60, frame: (n, s) => switchCubeFrame(n, s) },
  tuner: { every: 2, still: 0, frame: (n) => transmissionFrame(n) },
  seven: { every: 3, still: SEVEN_STEPS, start: 0, frame: (n) => sevenFrame(n) },
} satisfies Record<string, Spec>
export type AsciiKind = keyof typeof SPECS


/* ---------- Seams in characters (still) ---------- */

/** The ruler over Modules: a minor tick every character, a major every ten, in two rows. */
export function rulerHTML() {
  const c = new Canvas(LONG, 2)
  for (let x = 0; x < LONG; x++) {
    if (x % 10 === 0) c.put(x, 0, '|')
    c.put(x, 1, x % 10 === 0 ? '|' : x % 5 === 0 ? ':' : "'", x % 5 === 0 ? null : 'd')
  }
  return c.html()
}

/** The halftone into Accountability: Industries' orange dissolving in characters, densest first. */
export function halftoneHTML() {
  const ramp = ['@', '%', '*', '+', '.']
  const c = new Canvas(LONG, ramp.length)
  ramp.forEach((ch, y) => {
    for (let x = 0; x < LONG; x++) if (y < 2 || (x + y) % 2 === 0) c.put(x, y, ch)
  })
  return c.html()
}

/* ---------- 03 · The platform: the band's textures (still) ---------- */

/**
 * A job's texture on the orange band, typed: Infrastructure a grid of devices `[]`, Data a wall of vaults `[#]` laid in a
 * running bond like a lego wall, Patching the 7's lean in `/`, Compliance a checklist `[x] ------`. Four rows on the
 * band's 28px module, `w` characters wide (the panel, measured), whole tokens only, centred, so none is cut at the panel's
 * edge, and a clean gap where the pixel's clearing sits. Still: no motion, only the fit.
 */
export function bandFrame(job: number, w: number) {
  // each pattern a period of characters and the parts typed in it
  const patterns: [number, [number, string][]][] = [
    [4, [[0, '[]']]],
    [4, [[0, '[#]']]],
    [4, [[0, '/']]],
    [11, [[0, '[x]'], [4, '------']]],
  ]
  const [period, parts] = patterns[job] ?? patterns[0]!
  const span = Math.max(...parts.map(([at, p]) => at + p.length))
  const c = new Canvas(w, 4)
  const k = Math.max(1, Math.floor((w + period - span) / period))
  const o = Math.floor((w - (k * period - (period - span))) / 2)
  const cx = Math.floor(w / 2) // the pixel's clearing: three characters either side of the middle, on rows 1 and 2
  for (let y = 0; y < 4; y++) {
    const shift = job === 1 || job === 2 ? (y % 2) * (period / 2) : 0 // the bond, and the lean
    for (let i = -1; i <= k; i++)
      for (const [at, p] of parts) {
        const x = o + i * period + shift + at
        if (x < 0 || x + p.length > w) continue
        if ((y === 1 || y === 2) && x < cx + 3 && x + p.length > cx - 3) continue
        c.text(x, y, p)
      }
  }
  return c.html()
}
