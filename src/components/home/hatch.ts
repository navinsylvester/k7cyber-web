/**
 * Hatched drawings for the landing page (2026-12-03, Navin: art after the references' Blueprint, "ASCII but not pure
 * ASCII"): isometric shapes in paper with ink outlines, shaded by line hatching instead of tone, an orange part where it
 * matters. Pure string builders, so the server draws them and the client steps them on the page's clock alike.
 */

export const INK = '#0B0C0D'
export const PAPER = '#F4F3F0'
export const ORANGE = '#EC6A23'
const COS = 0.866
const f = (n: number) => Math.round(n * 10) / 10

/** Two hatches at 45°: light (a line every 4 units) and dense (every 2.4), under ids `${id}-l` and `${id}-d`. */
export function hatchDefs(id: string, ink = INK) {
  return (
    `<defs><pattern id="${id}-l" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">` +
    `<rect width="1" height="4" fill="${ink}"/></pattern>` +
    `<pattern id="${id}-d" width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">` +
    `<rect width="1" height="2.4" fill="${ink}"/></pattern></defs>`
  )
}

const poly = (pts: number[][], fill: string, stroke = INK, sw = 1.4) =>
  `<polygon points="${pts.map((p) => `${f(p[0]!)},${f(p[1]!)}`).join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`

/**
 * An isometric cube of edge `a` whose top corner is (x, y): the top face plain, the left face lightly hatched, the right
 * densely. `solid` paints it ink with paper edges and an orange top (the one cube the puzzle ends in).
 */
export function isoCube(id: string, x: number, y: number, a: number, opts: { top?: string; solid?: boolean } = {}) {
  const top = [[x, y], [x + a * COS, y + a / 2], [x, y + a], [x - a * COS, y + a / 2]]
  const left = [[x - a * COS, y + a / 2], [x, y + a], [x, y + 2 * a], [x - a * COS, y + 1.5 * a]]
  const right = [[x, y + a], [x + a * COS, y + a / 2], [x + a * COS, y + 1.5 * a], [x, y + 2 * a]]
  if (opts.solid)
    return poly(top, ORANGE, PAPER, 1.2) + poly(left, INK, PAPER, 1.2) + poly(right, '#1b1d20', PAPER, 1.2)
  return (
    poly(top, opts.top ?? PAPER) +
    poly(left, PAPER) +
    poly(left, `url(#${id}-l)`, 'none', 0) +
    poly(right, PAPER) +
    poly(right, `url(#${id}-d)`, 'none', 0) +
    poly(left, 'none') +
    poly(right, 'none')
  )
}

/* ---------- 03 · The platform: the four jobs' marks ---------- */

/** A job's mark as a hatched drawing, 72 × 72: a shield, a cylinder of data locked, cubes with one patched in, a ticked slab. */
export function jobIconSVG(job: number) {
  const id = `ji${job}`
  let body = ''
  if (job === 0) {
    // the shield: its thickness behind in ink, the face in paper, shaded on the right, the orange band across
    const face = 'M18 12 36 5 54 12V36Q54 52 36 64 18 52 18 36Z'
    body =
      `<path d="${face}" transform="translate(5 4)" fill="${INK}" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>` +
      `<clipPath id="${id}-c"><path d="${face}"/></clipPath>` +
      `<path d="${face}" fill="${PAPER}"/>` +
      `<g clip-path="url(#${id}-c)"><rect x="36" y="0" width="24" height="72" fill="url(#${id}-l)"/>` +
      `<rect x="10" y="31" width="52" height="6" fill="${ORANGE}"/></g>` +
      `<path d="${face}" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`
  } else if (job === 1) {
    // the cylinder: paper, shaded down its right side, an ink band round it with an orange keyhole
    const body0 = 'M14 18V54A22 9 0 0 0 58 54V18'
    body =
      `<clipPath id="${id}-c"><path d="${body0}Z"/></clipPath>` +
      `<path d="${body0}Z" fill="${PAPER}"/>` +
      `<g clip-path="url(#${id}-c)"><rect x="44" y="0" width="20" height="72" fill="url(#${id}-d)"/></g>` +
      `<path d="M14 32A22 9 0 0 0 58 32V41A22 9 0 0 1 14 41Z" fill="${INK}"/>` +
      `<rect x="33" y="37" width="6" height="6" fill="${ORANGE}"/>` +
      `<path d="${body0}" fill="none" stroke="${INK}" stroke-width="1.6"/>` +
      `<ellipse cx="36" cy="18" rx="22" ry="9" fill="${PAPER}" stroke="${INK}" stroke-width="1.6"/>`
  } else if (job === 2) {
    // the patch: a 2 × 2 of cubes, the back one missing and the orange one dropping into its place
    const a = 15
    const at = (i: number, j: number) => [36 + (i - j) * a * COS, 14 + (i + j) * (a / 2)] as const
    const [bx, by] = at(0, 0)
    body =
      isoCube(id, bx!, by! - 13, a, { top: ORANGE }) +
      isoCube(id, ...at(1, 0), a) +
      isoCube(id, ...at(0, 1), a) +
      isoCube(id, ...at(1, 1), a)
  } else {
    // the checked box: a cube, its front-left face plain with an orange tick set in that face's plane
    const a = 27
    const x = 36
    const y = 8
    const top = [[x, y], [x + a * COS, y + a / 2], [x, y + a], [x - a * COS, y + a / 2]]
    const left = [[x - a * COS, y + a / 2], [x, y + a], [x, y + 2 * a], [x - a * COS, y + 1.5 * a]]
    const right = [[x, y + a], [x + a * COS, y + a / 2], [x + a * COS, y + 1.5 * a], [x, y + 2 * a]]
    // the left face's own axes: u along its top edge, v down it
    const uv = (u: number, v: number) => [x - a * COS + u * a * COS, y + a / 2 + u * (a / 2) + v * a]
    const tick = [uv(0.18, 0.5), uv(0.42, 0.74), uv(0.84, 0.26)]
    body =
      poly(top, PAPER) + poly(top, `url(#${id}-l)`, 'none', 0) + poly(top, 'none') +
      poly(left, PAPER) +
      poly(right, PAPER) + poly(right, `url(#${id}-d)`, 'none', 0) + poly(right, 'none') +
      `<polyline points="${tick.map((q) => `${f(q[0]!)},${f(q[1]!)}`).join(' ')}" fill="none" stroke="${ORANGE}" stroke-width="5" stroke-linecap="square" stroke-linejoin="miter"/>`
  }
  return `<svg viewBox="0 0 72 72" width="72" height="72" aria-hidden="true">${hatchDefs(id)}${body}</svg>`
}

/* ---------- 01 · The puzzle: hatched cubes that fold ---------- */

type Placed = { x: number; y: number; a: number; solid?: boolean; k: number }

/**
 * The fold as frames of placed cubes on a 420 × 240 stage: nine loose (a 3 × 3 on the ground, spaced 1.5), snapped into
 * one block, the right then the left column sliding into the middle one, then the back and front rows, the one cube left
 * growing into the solid cube with the orange top; then the same frames back, the holds left out.
 */
const puzzleFrames = (() => {
  let frames: Placed[][] | null = null
  return () => {
    if (frames) return frames
    const out: Placed[][] = []
    const a0 = 34
    const place = (cubes: [number, number][], s: number, a = a0) =>
      cubes
        .map(([i, j]) => ({ x: 210 + (i - j) * a * COS * s, y: 82 + (i + j - 2) * (a / 2) * s, a, k: i + j + i / 10 }))
        .sort((p, q) => p.k - q.k)
    const add = (fr: Placed[], times = 1) => {
      for (let t = 0; t < times; t++) out.push(fr)
    }
    const all: [number, number][] = []
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) all.push([i, j])
    add(place(all, 1.5), 12)
    add(place(all, 1.25))
    add(place(all, 1), 5)
    const moved = (cubes: [number, number][], test: (c: [number, number]) => boolean, to: (c: [number, number], p: number) => [number, number], p: number) =>
      cubes.map((c) => (test(c) ? to(c, p) : c))
    let cur = all
    for (const p of [1 / 3, 2 / 3]) add(place(moved(cur, ([i]) => i === 2, ([i, j], q) => [i - q, j], p), 1))
    cur = cur.filter(([i]) => i !== 2)
    add(place(cur, 1), 3)
    for (const p of [1 / 3, 2 / 3]) add(place(moved(cur, ([i]) => i === 0, ([i, j], q) => [i + q, j], p), 1))
    cur = cur.filter(([i]) => i !== 0)
    add(place(cur, 1), 3)
    for (const p of [1 / 3, 2 / 3]) add(place(moved(cur, ([, j]) => j === 0, ([i, j], q) => [i, j + q], p), 1))
    cur = cur.filter(([, j]) => j !== 0)
    for (const p of [1 / 3, 2 / 3]) add(place(moved(cur, ([, j]) => j === 2, ([i, j], q) => [i, j - q], p), 1))
    cur = cur.filter(([, j]) => j !== 2)
    add(place(cur, 1), 5)
    const grow = [46, 60, 72, 80]
    grow.forEach((a, n) => {
      const last = n === grow.length - 1
      add([{ x: 210, y: 128 - a, a, solid: last, k: 0 }], last ? 34 : 1)
    })
    const back: Placed[][] = []
    for (let i = out.length - 1; i >= 0; i--) if (i === 0 || out[i] !== out[i - 1]) back.push(out[i]!)
    frames = [...out, ...back.slice(1)]
    return frames
  }
})()

/** The frame the fold rests on under reduced motion and on the server: the solid cube. */
export const PUZZLE_STILL = () => puzzleFrames().findIndex((fr) => fr.length === 1 && fr[0]!.solid)

export function puzzleFrame(n: number) {
  const fr = puzzleFrames()
  const cubes = fr[((n % fr.length) + fr.length) % fr.length]!
  return (
    `<svg viewBox="0 0 420 240" width="100%" aria-hidden="true">${hatchDefs('pz')}` +
    cubes.map((c) => isoCube('pz', c.x, c.y, c.a, { solid: c.solid })).join('') +
    `</svg>`
  )
}

/* ---------- A small isometric scene: boxes of any size, hatched, text set into a face ---------- */

/**
 * An isometric scene on a square stage. (u, v, z) projects to the screen with u running right and down, v left and down,
 * z up; a box shows its top plain, its front-left face (v at its far side) lightly hatched and its front-right face
 * (u at its far side) densely, all in paper with ink outlines. Draw back to front; `svg()` centres what was drawn.
 */
export class IsoScene {
  private parts: string[] = []
  private xs: number[] = []
  private ys: number[] = []
  constructor(
    readonly id: string,
    readonly size = 96,
  ) {}
  p(u: number, v: number, z: number): [number, number] {
    return [(u - v) * COS, (u + v) / 2 - z]
  }
  private track(pts: number[][]) {
    for (const q of pts) {
      this.xs.push(q[0]!)
      this.ys.push(q[1]!)
    }
  }
  poly(pts: number[][], fill: string, stroke = INK, sw = 1.4) {
    this.track(pts)
    this.parts.push(poly(pts, fill, stroke, sw))
    return this
  }
  raw(svg: string, pts: number[][] = []) {
    this.track(pts)
    this.parts.push(svg)
    return this
  }
  box(u: number, v: number, z: number, w: number, d: number, h: number, o: { top?: string; left?: string; right?: string; edge?: string } = {}) {
    const P = this.p.bind(this)
    const top = [P(u, v, z + h), P(u + w, v, z + h), P(u + w, v + d, z + h), P(u, v + d, z + h)]
    const left = [P(u, v + d, z), P(u + w, v + d, z), P(u + w, v + d, z + h), P(u, v + d, z + h)]
    const right = [P(u + w, v + d, z), P(u + w, v, z), P(u + w, v, z + h), P(u + w, v + d, z + h)]
    const e = o.edge ?? INK
    this.poly(top, o.top ?? PAPER, e)
    if (h > 0) {
      this.poly(left, o.left ?? PAPER, e)
      if (!o.left) this.raw(poly(left, `url(#${this.id}-l)`, 'none', 0)).raw(poly(left, 'none', e))
      this.poly(right, o.right ?? PAPER, e)
      if (!o.right) this.raw(poly(right, `url(#${this.id}-d)`, 'none', 0)).raw(poly(right, 'none', e))
    }
    return this
  }
  /** Text laid in the front-left face's plane (v fixed), starting at (u, z) and reading along u. */
  textLeft(s: string, u: number, v: number, z: number, size: number, fill: string, weight = 700) {
    const [x, y] = this.p(u, v, z)
    this.parts.push(
      `<text transform="matrix(${COS} 0.5 0 1 ${f(x)} ${f(y)})" font-family="IBM Plex Mono,ui-monospace,Menlo,Consolas,monospace" font-size="${size}" font-weight="${weight}" fill="${fill}">${s}</text>`,
    )
    return this
  }
  /** Text laid in the front-right face's plane (u fixed), starting at (v, z) and reading toward smaller v. */
  textRight(s: string, u: number, v: number, z: number, size: number, fill: string, weight = 700) {
    const [x, y] = this.p(u, v, z)
    this.parts.push(
      `<text transform="matrix(${COS} -0.5 0 1 ${f(x)} ${f(y)})" font-family="IBM Plex Mono,ui-monospace,Menlo,Consolas,monospace" font-size="${size}" font-weight="${weight}" fill="${fill}">${s}</text>`,
    )
    return this
  }
  /**
   * The drawing, centred on a stage `w` × `h` (in the scene's units), shown at `w` × `h` pixels; with `fit` the stage is
   * the drawing's own square plus `pad`, shown at `size` pixels, so every mark fills its box alike.
   */
  svg(w = this.size, h = this.size, o: { fit?: boolean; pad?: number; fluid?: boolean; view?: [number, number, number, number] } = {}) {
    if (o.view) {
      const [vx, vy, vw, vh] = o.view
      return `<svg viewBox="${vx} ${vy} ${vw} ${vh}" width="${w}" height="${h}" aria-hidden="true">${hatchDefs(this.id)}${this.parts.join('')}</svg>`
    }
    const x0 = Math.min(...this.xs)
    const x1 = Math.max(...this.xs)
    const y0 = Math.min(...this.ys)
    const y1 = Math.max(...this.ys)
    const cx = (x0 + x1) / 2
    const cy = (y0 + y1) / 2
    let vw = w
    let vh = h
    if (o.fit) vw = vh = Math.max(x1 - x0, y1 - y0) + 2 * (o.pad ?? 3)
    const size = o.fluid ? ' width="100%"' : o.fit ? ` width="${this.size}" height="${this.size}"` : ` width="${w}" height="${h}"`
    return (
      `<svg viewBox="${f(cx - vw / 2)} ${f(cy - vh / 2)} ${f(vw)} ${f(vh)}"${size} aria-hidden="true">` +
      `${hatchDefs(this.id)}${this.parts.join('')}</svg>`
    )
  }
}

/* ---------- 05 · Industries: the sectors' marks in the platform's hatched style ---------- */

/** A sector's mark, 96 × 96, drawn as the platform's are: bank, cap, capitol, cross, factory, chip, bag, and the bubble. */
export function industryIconSVG(k: number) {
  const s = new IsoScene(`in${k}`)
  const P = s.p.bind(s)
  if (k === 0) {
    // BFSI: a bank, its plinth, core and four columns, the roof and the pediment
    s.box(0, 0, 0, 46, 30, 5).box(3, 2, 5, 40, 20, 20)
    for (const u of [4, 15, 27, 38]) s.box(u, 23, 5, 4, 4, 20)
    s.box(-2, -2, 25, 50, 34, 5)
    s.poly([P(-2, 32, 30), P(48, 32, 30), P(23, 32, 41)], PAPER)
    s.raw(poly([P(-2, 32, 30), P(48, 32, 30), P(23, 32, 41)], `url(#${s.id}-l)`, 'none', 0)).raw(poly([P(-2, 32, 30), P(48, 32, 30), P(23, 32, 41)], 'none'))
    s.box(19, 31, 33, 8, 1, 3, { top: ORANGE, left: ORANGE, right: ORANGE })
  } else if (k === 1) {
    // Education: the mortarboard on its cap, the orange tassel hanging from the corner
    s.box(12, 12, 0, 22, 22, 12).box(-1, -1, 12, 48, 48, 3)
    const [a, b] = P(23, 23, 15)
    const [c, d] = P(47, 23, 15)
    const [e, g] = P(47, 23, 1)
    s.raw(`<polyline points="${f(a)},${f(b)} ${f(c)},${f(d)} ${f(e)},${f(g)}" fill="none" stroke="${ORANGE}" stroke-width="2.5"/>`, [[a, b], [c, d], [e, g]])
    s.box(45.5, 21.5, -4, 3, 3, 5, { top: ORANGE, left: ORANGE, right: ORANGE })
  } else if (k === 2) {
    // Government: the hall, its drum and dome, and the orange flag on the pole
    s.box(0, 0, 0, 44, 28, 16).box(14, 7, 16, 16, 14, 5)
    const [cx, cy] = P(22, 14, 21)
    const r = 13
    s.raw(
      `<path d="M${f(cx - r)} ${f(cy)}A${r} ${r} 0 0 1 ${f(cx + r)} ${f(cy)}Z" fill="${PAPER}" stroke="${INK}" stroke-width="1.4"/>` +
        `<clipPath id="${s.id}-dome"><path d="M${f(cx - r)} ${f(cy)}A${r} ${r} 0 0 1 ${f(cx + r)} ${f(cy)}Z"/></clipPath>` +
        `<rect x="${f(cx)}" y="${f(cy - r)}" width="${r}" height="${r}" fill="url(#${s.id}-d)" clip-path="url(#${s.id}-dome)"/>` +
        `<path d="M${f(cx - r)} ${f(cy)}A${r} ${r} 0 0 1 ${f(cx + r)} ${f(cy)}Z" fill="none" stroke="${INK}" stroke-width="1.4"/>` +
        `<line x1="${f(cx)}" y1="${f(cy - r)}" x2="${f(cx)}" y2="${f(cy - r - 16)}" stroke="${INK}" stroke-width="1.6"/>` +
        `<rect x="${f(cx)}" y="${f(cy - r - 16)}" width="11" height="7" fill="${ORANGE}"/>`,
      [[cx - r, cy], [cx + r, cy], [cx + 11, cy - r - 16]],
    )
  } else if (k === 3) {
    // Healthcare: a cross of five blocks, the middle one's top orange
    const c = 13
    for (const [i, j] of [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]] as const)
      s.box(i * c, j * c, 0, c, c, 13, i === 1 && j === 1 ? { top: ORANGE } : {})
  } else if (k === 4) {
    // Manufacturing: the shed with its sawtooth roof and a chimney topped orange
    s.box(34, 2, 14, 7, 7, 20, { top: ORANGE })
    s.box(0, 0, 0, 48, 24, 14)
    for (const u of [0, 16, 32]) {
      const tri = [P(u, 24, 14), P(u + 16, 24, 14), P(u + 16, 24, 26)]
      s.poly(tri, PAPER).raw(poly(tri, `url(#${s.id}-l)`, 'none', 0)).raw(poly(tri, 'none'))
    }
  } else if (k === 5) {
    // IT/ITES: a chip, its legs along the two near sides, the orange core on top
    s.box(0, 0, 0, 38, 38, 6)
    for (const t of [6, 15, 24, 32]) {
      s.box(t - 1.5, 38, 0, 3, 5, 3)
      s.box(38, t - 1.5, 0, 5, 3, 3)
    }
    s.box(12, 12, 6, 14, 14, 3, { top: ORANGE })
  } else if (k === 6) {
    // Retail: a shopping bag, an orange band round it, the handle arching over
    s.box(0, 0, 0, 30, 14, 32)
    const band = [P(0, 14, 9), P(30, 14, 9), P(30, 14, 14), P(0, 14, 14)]
    s.poly(band, ORANGE)
    const [a, b] = P(8, 7, 32)
    const [c, d] = P(22, 7, 32)
    s.raw(`<path d="M${f(a)} ${f(b)}C${f(a)} ${f(b - 18)} ${f(c)} ${f(d - 18)} ${f(c)} ${f(d)}" fill="none" stroke="${INK}" stroke-width="2.4"/>`, [[a, b - 14], [c, d]])
  } else {
    // Not on the list: a speech bubble standing on its tail, three dots on its face, the last orange
    const tail = [P(6, 8, 0), P(15, 8, 0), P(3, 8, -9)]
    s.poly(tail, PAPER).raw(poly(tail, `url(#${s.id}-l)`, 'none', 0)).raw(poly(tail, 'none'))
    s.box(0, 0, 0, 44, 8, 28)
    ;[10, 20, 30].forEach((u, i) => {
      const dot = [P(u, 8, 11), P(u + 5, 8, 11), P(u + 5, 8, 17), P(u, 8, 17)]
      s.poly(dot, i === 2 ? ORANGE : INK, i === 2 ? ORANGE : INK, 0.5)
    })
  }
  return s.svg(96, 96, { fit: true, pad: 3 })
}

/* ---------- 07 · K7 Labs: the tray of samples ---------- */

const CAUGHT_CELLS = ['A9', 'B3', 'C11', 'E6', 'F2', 'G10', 'H7']
const BENCH_CELL = 'D5'

/**
 * The sample plate as shaded cubes, after the puzzle (2026-12-03, Navin): a tray of 12 × 8 cubes seen from the page's
 * isometric angle, ruled into cubes, its right side hatched and its front plain where K7 LABS and PLATE 07 are set in,
 * the caught samples' tops orange, the one on the bench lifted out of its slot (the slot left dark). Still.
 */
export function labsPlateSVG() {
  const s = new IsoScene('lp')
  const c = 15
  const cols = 12
  const rows = 8
  const h = c
  const P = s.p.bind(s)
  s.box(0, 0, 0, cols * c, rows * c, h, { left: PAPER })
  // the grid on the top and down the two faces
  let lines = ''
  const seg = (a: [number, number], b: [number, number], w = 1) =>
    `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" stroke="${INK}" stroke-width="${w}"/>`
  for (let i = 1; i < cols; i++) lines += seg(P(i * c, 0, h), P(i * c, rows * c, h)) + seg(P(i * c, rows * c, h), P(i * c, rows * c, 0))
  for (let j = 1; j < rows; j++) lines += seg(P(0, j * c, h), P(cols * c, j * c, h)) + seg(P(cols * c, j * c, h), P(cols * c, j * c, 0))
  s.raw(lines)
  const cell = (id: string) => {
    const r = 'ABCDEFGH'.indexOf(id[0]!)
    const k = Number(id.slice(1)) - 1
    return [k * c, r * c] as const
  }
  for (const id of CAUGHT_CELLS) {
    const [u, v] = cell(id)
    s.poly([P(u, v, h), P(u + c, v, h), P(u + c, v + c, h), P(u, v + c, h)], ORANGE, INK, 1)
  }
  const [bu, bv] = cell(BENCH_CELL)
  s.poly([P(bu, bv, h), P(bu + c, bv, h), P(bu + c, bv + c, h), P(bu, bv + c, h)], INK, INK, 1)
  s.box(bu, bv, h + 18, c, c, c)
  s.textLeft('K7 LABS', 5, rows * c, 4, 10, INK)
  s.textLeft('PLATE 07', cols * c - 52, rows * c, 4, 8, INK, 500)
  return s.svg(300, 200, { fluid: true })
}

/* ---------- 04 · Modules: the add-ons' switches as cubes ---------- */

/**
 * An add-on's switch in the puzzle's style (2026-12-03, Navin): a hatched slab for the track and a cube for the knob,
 * which steps along it (pos 0, 1, 2) and, home at the far end, turns the puzzle's solid cube, ink with an orange top.
 * The same turn as before: each add-on on its own beat of a 10.8 s cycle (`seed` its place in the list); the artboard's.
 */
export function switchCubeFrame(n: number, seed: number) {
  const p = (((n - seed * 17) % 180) + 180) % 180
  return switchSVG(p < 6 || p >= 130 ? 0 : p === 6 || p === 129 ? 1 : 2, seed)
}

/** A switch at rest or mid-travel: `pos` 0 off, 1 halfway, 2 on (the solid cube); the site's picker draws it from its state. */
export function switchSVG(pos: number, seed: number) {
  const sc = new IsoScene(`sw${seed}`)
  sc.box(0, 0, 0, 32, 10, 4)
  sc.box(pos * 11, 0, 4, 10, 10, 10, pos === 2 ? { top: ORANGE, left: INK, right: '#1b1d20', edge: PAPER } : {})
  return sc.svg(56, 52, { view: [-11, -16, 41, 38] })
}

/* ---------- 00 · The hero's feeds: towers of cubes ---------- */

/**
 * A feed's level as a tower of cubes (2026-12-03, Navin: the hero's animation in the puzzle's 3D cubes): up to four
 * stacked, rising and falling a cube at a time toward a target that moves every six steps (`seed` the feed, 1–6). The
 * seventh (`seed` 0) holds steady: four of the puzzle's solid cubes, ink with orange tops.
 */
export function towerFrame(n: number, seed: number) {
  const a = 7
  const max = 4
  let level = max
  if (seed > 0) {
    const j = Math.floor(n / 6)
    const t0 = 1 + Math.floor(hash01(seed, j) * max)
    const t1 = 1 + Math.floor(hash01(seed, j + 1) * max)
    level = Math.round(t0 + ((t1 - t0) * (((n % 6) + 6) % 6)) / 6)
  }
  const sc = new IsoScene(`tw${seed}`)
  for (let k = 0; k < level; k++)
    sc.box(0, 0, k * a, a, a, a, seed === 0 ? { top: ORANGE, left: INK, right: '#1b1d20', edge: PAPER } : {})
  return sc.svg(22, 61, { view: [-7, -31, 14, 39] })
}

/** A deterministic 0–1 hash of two integers (as ascii.ts's), so the server's frame is the client's. */
function hash01(a: number, b: number) {
  let x = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0
  x = Math.imul(x ^ (x >>> 13), 1274126177)
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

/* ---------- 02 · How it works: the rack, a bowling game in reverse ---------- */

/**
 * How it works as a bowling rack in reverse (2026-12-03, Navin: pins come into layers and settle on one, in cubes): on a
 * triangular rack seen at the page's isometric angle, pins built of cubes (a base, a belly, a neck, a head, each a hatched
 * box) arrive in layers: eight drop into the back row (the sources), slide forward in three groups and settle as three
 * bigger pins (the stages), which slide forward again and settle as one, the solid pin with its orange head (the
 * verdict); it holds, lifts away, and the next rack comes in. One cycle of RACK.period steps; `rackFrame(p)` draws step p.
 */
export const RACK = {
  period: 40,
  drop: 0, // source pin k drops in over steps k … k + 2
  groups: [[0, 1, 2], [3, 4, 5], [6, 7]] as const,
  slide: [11, 13, 15], // group g slides forward over four steps from here, its stage pin settling the step after
  merge: 21, // the three stage pins slide forward over four steps; the verdict settles the step after
  lift: 36, // the verdict lifts away over the last four steps
}
export const rackStageAt = (g: number) => RACK.slide[g]! + 4
export const RACK_VERDICT = RACK.merge + 4

const SRC_ROW = 0
const STAGE_ROW = 62
const FRONT_ROW = 116
const srcSpot = (k: number) => [SRC_ROW, (k - 3.5) * 22] as const // [u + v, u − v]
const stageSpot = (g: number) => [STAGE_ROW, (g - 1) * 38] as const
const FRONT = [FRONT_ROW, 0] as const
const lerp = (a: readonly [number, number], b: readonly [number, number], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as const

/** A pin of cubes standing at (sum, diff) = (u + v, u − v), raised by `lift`, `k` its scale. */
function pin(sc: IsoScene, at: readonly [number, number], k: number, lift = 0, solid = false) {
  const u = (at[0] + at[1]) / 2
  const v = (at[0] - at[1]) / 2
  const dark = { top: '#2B2E32', left: INK, right: '#1b1d20', edge: PAPER }
  const parts: [number, number, number][] = [
    [8, 0, 5],
    [11, 5, 12],
    [6, 17, 6],
    [9, 23, 8],
  ]
  parts.forEach(([w, z, h], i) => {
    const W = w * k
    const o = solid ? (i === 3 ? { ...dark, top: ORANGE } : dark) : {}
    sc.box(u - W / 2, v - W / 2, lift + z * k, W, W, h * k, o)
  })
}

export function rackFrame(p: number) {
  const sc = new IsoScene('rk')
  const P = sc.p.bind(sc)
  // the rack: a triangular plate under the three rows, its two near edges hatched down to the floor
  const corner = (sum: number, diff: number) => [(sum + diff) / 2, (sum - diff) / 2] as const
  const [bu1, bv1] = corner(SRC_ROW - 16, -96)
  const [bu2, bv2] = corner(SRC_ROW - 16, 96)
  const [fu, fv] = corner(FRONT_ROW + 22, 0)
  const top = [P(bu1, bv1, 0), P(bu2, bv2, 0), P(fu, fv, 0)]
  sc.poly(top, '#2B2E32', PAPER, 1.2)
  for (const [a, b] of [[[bu1, bv1], [fu, fv]], [[fu, fv], [bu2, bv2]]] as const) {
    const face = [P(a[0], a[1], 0), P(b[0], b[1], 0), P(b[0], b[1], -6), P(a[0], a[1], -6)]
    sc.poly(face, '#1b1d20', PAPER, 1.2).raw(poly(face, 'url(#rk-pl)', 'none', 0))
  }
  // what stands on it at step p, back to front
  const pins: { at: readonly [number, number]; k: number; lift: number; solid?: boolean }[] = []
  RACK.groups.forEach((grp, g) => {
    const t0 = RACK.slide[g]!
    for (const k of grp) {
      const d = p - (RACK.drop + k)
      if (d < 0 || p >= t0 + 4) continue
      const lift = d < 2 ? 24 - d * 12 : 0
      const t = p < t0 ? 0 : (p - t0 + 1) / 4
      pins.push({ at: lerp(srcSpot(k), stageSpot(g), t), k: 1.2, lift })
    }
    if (p >= t0 + 4 && p < RACK.merge + 4) {
      const t = p < RACK.merge ? 0 : (p - RACK.merge + 1) / 4
      pins.push({ at: lerp(stageSpot(g), FRONT, t), k: 1.6, lift: 0 })
    }
  })
  if (p >= RACK_VERDICT) pins.push({ at: FRONT, k: 2.1, lift: p >= RACK.lift ? (p - RACK.lift + 1) * 14 : 0, solid: true })
  pins.sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1])
  for (const q of pins) pin(sc, q.at, q.k, q.lift, q.solid)
  const pl = `<pattern id="rk-pl" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1" height="3" fill="${PAPER}" fill-opacity="0.35"/></pattern>`
  return sc.svg(300, 240, { view: [-104, -72, 208, 152], fluid: true }).replace('</defs>', `${pl}</defs>`)
}

/* ---------- 06 · Accountability: two cubes locking ---------- */

export const BOND_STEPS = 6

/**
 * YOU and K7 as cubes (2026-12-03, Navin: a cube-shaded animation for Accountability, in place of the chain): YOU's cube
 * in paper, hatched; K7's the puzzle's solid cube, ink with an orange top, sliding in along the ground in BOND_STEPS steps
 * until it locks against YOU's face to make one block, an orange seam along the join; from then on, still.
 */
export function bondFrame(n: number) {
  const a = 56
  const off = Math.max(0, BOND_STEPS - Math.max(0, n)) * 12
  const sc = new IsoScene('bd')
  sc.box(0, 0, 0, a, a, a)
  sc.box(a + off, 0, 0, a, a, a, { top: ORANGE, left: INK, right: '#1b1d20', edge: PAPER })
  if (off === 0) {
    const [x1, y1] = sc.p(a, 0, a)
    const [x2, y2] = sc.p(a, a, a)
    const [x3, y3] = sc.p(a, a, 0)
    sc.raw(`<polyline points="${f(x1)},${f(y1)} ${f(x2)},${f(y2)} ${f(x3)},${f(y3)}" fill="none" stroke="${ORANGE}" stroke-width="3"/>`)
  }
  return sc.svg(300, 200, { view: [-62, -66, 236, 176], fluid: true })
}

/* ---------- 08 · Customers: the transmission ---------- */

/**
 * The tuner's signal as cubes (2026-12-03, Navin: a 3D cube transmission for Customers): a wall of cube columns seen from
 * the front at the How it works blocks' 45° (a hatched top and a hatched side on each), their heights rolling along as a
 * travelling wave a step at a time; the cubes at the wave's peaks orange-topped.
 */
export function transmissionFrame(n: number) {
  const W = 14
  const D = 7
  const cols = 30
  const rows = 4
  const H = rows * W + D
  let out = hatchDefs('tx')
  const face = (pts: number[][], fill: string) => poly(pts, fill, INK, 1.1)
  for (let k = 0; k < cols; k++) {
    const h = Math.max(1, Math.min(rows, Math.round(2.5 + 1.6 * Math.sin((2 * Math.PI * (k - n * 0.75)) / 11))))
    const x = k * W
    for (let j = 0; j < h; j++) {
      const y = H - (j + 1) * W
      const peak = h === rows && j === h - 1
      const front = [[x, y], [x + W, y], [x + W, y + W], [x, y + W]]
      const top = [[x, y], [x + D, y - D], [x + W + D, y - D], [x + W, y]]
      const side = [[x + W, y], [x + W + D, y - D], [x + W + D, y + W - D], [x + W, y + W]]
      out += face(front, PAPER)
      if (j === h - 1) out += face(top, peak ? ORANGE : PAPER) + (peak ? '' : poly(top, 'url(#tx-l)', 'none', 0) + face(top, 'none'))
      out += face(side, PAPER) + poly(side, 'url(#tx-d)', 'none', 0) + face(side, 'none')
    }
  }
  return `<svg viewBox="-1 -1 ${cols * W + D + 2} ${H + 2}" width="100%" aria-hidden="true">${out}</svg>`
}

/* ---------- The footer: a 7 of seven cubes ---------- */

export const SEVEN_STEPS = 5

/**
 * The footer's mark (2026-12-03, Navin: the menu and the footer in the page's language): a 7 built of seven of the page's
 * hatched cubes, standing in the u–z plane, its top bar four cubes and its stroke three stepping down to the left; the
 * corner cube, the seventh, is the puzzle's solid one (ink, an orange top) and drops into its place over SEVEN_STEPS steps
 * when the footer comes into view; from then on, still. Reduced motion and the server show it in place.
 */
export function sevenFrame(n: number) {
  const a = 22
  const off = Math.max(0, SEVEN_STEPS - Math.max(0, n)) * 9
  const sc = new IsoScene('sv')
  // [u, z] in cubes, drawn back to front (u, then z); the corner [3, 3] last
  const cells: [number, number][] = [[0, 3], [1, 0], [1, 3], [2, 1], [2, 3], [3, 2]]
  for (const [u, z] of cells) sc.box(u * a, 0, z * a, a, a, a)
  sc.box(3 * a, 0, 3 * a + off, a, a, a, { top: ORANGE, left: INK, right: '#1b1d20', edge: PAPER })
  return sc.svg(184, 246, { view: [-24, -104, 106, 142], fluid: true })
}
