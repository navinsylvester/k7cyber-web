/**
 * The homepage menu's marks (2026-12-03, Navin: a normal dropdown, each option with a 3D cube identifying it): an
 * isometric cube in the page's hatched style, the option's code printed on its front-left face (MDR, DLP, BFSI, CVE …),
 * its right face hatched. The code comes from the label (a few set by hand below, the rest worked out: an acronym in the
 * label, else the initials of its words, else a word's first three letters), so an option added in /admin gets a mark
 * too. K7 Seventh Sense's own editions are the puzzle's solid cube. The top takes `--mc-top`, so a hovered row can turn
 * it orange from CSS. Kept apart from hatch.ts so the site header carries only this.
 */

const COS = 0.866
const INK = '#0B0C0D'
const PAPER = '#F4F3F0'
const ORANGE = '#EC6A23'
const f = (n: number) => Math.round(n * 10) / 10

const STOP = new Set(['k7', 'and', 'of', 'the', 'for', 'a', '&', 'vs', 'seventh', 'sense'])
const CODES: Record<string, string> = {
  'AI Readiness Assessment': 'AIR',
  'AI Maturity Assessment': 'AIM',
  'Partner programme': 'PGM',
  'Become a partner': 'JOIN',
  'Partner portal': 'PRTL',
  'Contact Us': '@',
  Careers: 'JOBS',
  Leadership: 'LEAD',
  'About K7': 'K7',
  'K7 Labs': 'LABS',
  'Lab Blog': 'BLOG',
  'Vulnerability Information': 'CVE',
  'Top Threats': 'TOP',
  'Threat Reports': 'RPT',
  'K7 vs CrowdStrike': 'VS',
  Certifications: 'CERT',
  Testimonials: 'QTE',
  News: 'NEWS',
  Events: 'EVT',
  Insight: 'INS',
  Healthcare: 'MED',
  Manufacturing: 'MFG',
  Retail: 'RTL',
  'Professional Services': 'PRO',
  'K7 Next Generation Firewall': 'NGFW',
  'K7 Connect 500': 'C500',
}

export function menuCode(label: string) {
  const k = label.trim()
  if (CODES[k]) return CODES[k]!
  const words = k.split(/\s+/).filter((w) => w && !STOP.has(w.toLowerCase()))
  if (!words.length) return k.slice(0, 3).toUpperCase()
  const acr =
    words.find((w) => /^[A-Z0-9][A-Z0-9-]+$/.test(w) && /[A-Z]/.test(w)) ??
    words.find((w) => (w.match(/[A-Z]/g) ?? []).length >= 2)
  if (acr) return acr.toUpperCase().slice(0, 6)
  if (words.length === 1) return words[0]!.slice(0, 3).toUpperCase()
  return words
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 4)
}

const poly = (pts: number[][], fill: string, stroke: string, extra = '') =>
  `<polygon points="${pts.map((p) => `${f(p[0]!)},${f(p[1]!)}`).join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="1.3" stroke-linejoin="round"${extra}/>`

/** The option's cube: 24 units on an edge, shown at whatever width CSS gives it. */
export function menuCubeSVG(label: string) {
  const code = menuCode(label)
  const solid = /seventh sense/i.test(label)
  const a = 24
  const P = (u: number, v: number, z: number) => [(u - v) * COS, (u + v) / 2 - z]
  const top = [P(0, 0, a), P(a, 0, a), P(a, a, a), P(0, a, a)]
  const left = [P(0, a, 0), P(a, a, 0), P(a, a, a), P(0, a, a)]
  const right = [P(a, a, 0), P(a, 0, 0), P(a, 0, a), P(a, a, a)]
  const edge = solid ? PAPER : INK
  const size = Math.min(11, (a * COS * 0.94) / (code.length * 0.6))
  const [tx, ty] = P(a / 2, a, a / 2 - size * 0.36)
  const esc = code.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  return (
    `<svg viewBox="${f(-a * COS - 2)} ${-a - 2} ${f(2 * a * COS + 4)} ${2 * a + 4}" aria-hidden="true">` +
    `<defs><pattern id="mc-d" width="2.6" height="2.6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">` +
    `<rect width="1" height="2.6" fill="${INK}"/></pattern></defs>` +
    poly(top, solid ? ORANGE : PAPER, edge, solid ? '' : ` style="fill:var(--mc-top,${PAPER})"`) +
    poly(left, solid ? INK : PAPER, edge) +
    poly(right, solid ? '#1b1d20' : PAPER, edge) +
    (solid ? '' : poly(right, 'url(#mc-d)', 'none') + poly(right, 'none', edge)) +
    `<text transform="matrix(${COS} 0.5 0 1 ${f(tx!)} ${f(ty!)})" text-anchor="middle" font-family="IBM Plex Mono,ui-monospace,Menlo,Consolas,monospace" font-size="${f(size)}" font-weight="700" fill="${solid ? PAPER : INK}">${esc}</text>` +
    `</svg>`
  )
}
