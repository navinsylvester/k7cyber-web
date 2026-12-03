/**
 * Earth for the landing page: a rough land map (coastlines as [lon, lat] rings, rasterised once at 2°) and, from it, the
 * dotted globe behind K7 Labs' stats. (Until 2026-12-03 it also drew 06's ASCII globe, now the chain in hatch.ts.)
 */

/** Rough coastlines as [lon, lat] rings, enough for a globe 35 characters wide. */
const LAND: [number, number][][] = [
  // North America and Central America
  [[-168, 66], [-162, 70], [-140, 70], [-128, 70], [-110, 73], [-95, 72], [-85, 70], [-80, 64], [-78, 58], [-90, 57], [-94, 60], [-82, 52], [-78, 52], [-65, 60], [-62, 54], [-56, 52], [-60, 47], [-66, 44], [-70, 42], [-76, 38], [-76, 35], [-81, 31], [-80, 25], [-82, 27], [-84, 30], [-90, 29], [-97, 27], [-97, 22], [-94, 18], [-88, 21], [-87, 16], [-83, 15], [-83, 10], [-78, 8], [-80, 7], [-84, 9], [-86, 12], [-92, 14], [-96, 16], [-105, 20], [-106, 23], [-110, 24], [-112, 29], [-115, 31], [-117, 32], [-120, 34], [-124, 40], [-124, 47], [-125, 50], [-131, 54], [-137, 58], [-146, 60], [-152, 59], [-158, 57], [-164, 55], [-158, 59], [-165, 62], [-166, 65]],
  // the Canadian Arctic islands
  [[-125, 72], [-110, 76], [-95, 80], [-75, 83], [-65, 82], [-80, 73], [-90, 70], [-105, 69]],
  // Greenland
  [[-73, 78], [-60, 82], [-30, 83], [-20, 80], [-20, 72], [-24, 70], [-40, 65], [-44, 60], [-50, 62], [-54, 67], [-58, 74], [-68, 76]],
  // South America
  [[-80, 8], [-72, 12], [-62, 11], [-52, 5], [-50, 0], [-44, -2], [-35, -6], [-38, -13], [-40, -22], [-48, -26], [-53, -34], [-58, -38], [-62, -40], [-65, -45], [-68, -50], [-69, -55], [-74, -52], [-75, -46], [-73, -38], [-71, -30], [-71, -18], [-76, -14], [-81, -6], [-80, -1], [-78, 2], [-77, 7]],
  // Europe
  [[-10, 36], [-9, 43], [-2, 44], [-5, 48], [2, 51], [5, 53], [8, 57], [10, 54], [14, 55], [20, 57], [24, 60], [30, 60], [40, 66], [44, 66], [60, 69], [60, 55], [50, 45], [40, 42], [36, 41], [29, 41], [26, 40], [23, 38], [22, 40], [19, 41], [16, 38], [15, 40], [12, 44], [8, 44], [3, 43], [-1, 37], [-6, 36]],
  // Scandinavia
  [[5, 58], [5, 62], [12, 66], [16, 69], [22, 70], [28, 71], [32, 70], [30, 66], [24, 65], [22, 62], [18, 60], [16, 56], [12, 56], [10, 59], [8, 58]],
  // Great Britain and Ireland
  [[-5, 50], [1, 51], [2, 53], [-1, 55], [-2, 57], [-4, 59], [-6, 58], [-5, 55], [-3, 54], [-4, 52], [-6, 51]],
  [[-10, 52], [-6, 52], [-6, 55], [-8, 55], [-10, 54]],
  // Asia, with Arabia, India and Indochina
  [[26, 40], [27, 37], [36, 36], [35, 33], [34, 29], [35, 28], [39, 21], [43, 13], [45, 13], [52, 16], [55, 17], [59, 22], [57, 22], [56, 24], [52, 24], [50, 26], [48, 30], [50, 30], [52, 28], [56, 27], [57, 25], [62, 25], [68, 24], [70, 22], [73, 20], [73, 15], [77, 8], [80, 10], [80, 16], [85, 20], [87, 21], [89, 22], [92, 22], [94, 19], [97, 17], [98, 15], [98, 10], [100, 7], [103, 4], [104, 1], [101, 3], [99, 8], [100, 13], [103, 10], [106, 9], [109, 12], [106, 18], [108, 22], [111, 21], [117, 23], [121, 28], [122, 31], [119, 34], [122, 37], [119, 39], [122, 40], [124, 40], [127, 39], [126, 35], [128, 38], [130, 42], [135, 43], [141, 48], [138, 54], [142, 59], [150, 59], [156, 51], [160, 55], [163, 60], [170, 60], [180, 65], [180, 68], [170, 70], [150, 72], [130, 72], [112, 76], [100, 78], [80, 73], [70, 73], [60, 69], [60, 55], [50, 45], [40, 42], [36, 41], [29, 41]],
  // Africa and Madagascar
  [[-17, 21], [-16, 28], [-10, 30], [-6, 36], [10, 37], [11, 33], [20, 31], [25, 32], [32, 31], [34, 28], [37, 22], [39, 16], [43, 12], [51, 12], [48, 6], [41, -2], [40, -10], [40, -16], [35, -24], [33, -27], [27, -34], [20, -35], [18, -30], [15, -27], [12, -17], [13, -12], [12, -5], [9, -1], [9, 4], [6, 4], [2, 6], [-4, 5], [-8, 4], [-12, 7], [-15, 11], [-17, 15]],
  [[44, -25], [47, -25], [50, -16], [49, -12], [44, -17]],
  // Sri Lanka, Japan, the islands of Southeast Asia, New Guinea
  [[80, 10], [82, 8], [81, 6], [80, 7]],
  [[130, 31], [132, 34], [136, 35], [140, 36], [141, 40], [142, 43], [145, 44], [141, 45], [139, 40], [138, 37], [135, 35], [131, 34]],
  [[95, 6], [100, 2], [106, -6], [102, -4], [98, 0]],
  [[109, 2], [115, 5], [119, 6], [118, 1], [116, -4], [110, -3]],
  [[105, -6], [114, -7], [114, -8], [106, -7]],
  [[131, -1], [138, -2], [147, -6], [150, -10], [141, -9], [137, -5], [132, -4]],
  [[120, 18], [122, 18], [124, 13], [126, 7], [122, 7], [121, 13]],
  // Australia and New Zealand
  [[114, -22], [114, -34], [118, -35], [124, -34], [131, -31], [137, -34], [140, -38], [146, -39], [150, -37], [153, -32], [153, -25], [146, -19], [142, -11], [141, -17], [136, -12], [130, -12], [125, -15], [122, -18]],
  [[172, -35], [175, -37], [178, -38], [174, -41], [172, -44], [167, -46], [168, -44], [171, -41]],
]

const RES = 2 // degrees per cell of the land mask
const MW = 360 / RES
const MH = 180 / RES
let mask: Uint8Array | null = null

function inRing(lon: number, lat: number, ring: [number, number][]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function landMask() {
  if (mask) return mask
  const boxes = LAND.map((ring) => {
    const xs = ring.map((p) => p[0])
    const ys = ring.map((p) => p[1])
    return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  })
  mask = new Uint8Array(MW * MH)
  for (let y = 0; y < MH; y++) {
    const lat = 90 - (y + 0.5) * RES
    for (let x = 0; x < MW; x++) {
      const lon = -180 + (x + 0.5) * RES
      let land = lat < -68 // Antarctica
      for (let k = 0; !land && k < LAND.length; k++) {
        const b = boxes[k]
        if (lon >= b[0] && lon <= b[1] && lat >= b[2] && lat <= b[3] && inRing(lon, lat, LAND[k])) land = true
      }
      mask[y * MW + x] = land ? 1 : 0
    }
  }
  return mask
}

export function isLand(lon: number, lat: number) {
  const m = landMask()
  const x = Math.floor((((lon + 180) % 360) + 360) % 360 / RES) % MW
  const y = Math.min(MH - 1, Math.max(0, Math.floor((90 - lat) / RES)))
  return m[y * MW + x] === 1
}

/**
 * The dotted globe behind K7 Labs' stats (2026-12-03, Navin: after the references): Earth as a matrix of square dots on
 * an even screen grid, the land in paper at half strength, the sea every other dot and faint, tipped to show India and
 * the Gulf, an orange rim along the lit edge. Still; drawn in the browser (a few thousand dots, kept out of the HTML).
 */
export function dotGlobeSVG() {
  const R = 380
  const step = 8
  const lon0 = 78
  const tilt = (22 * Math.PI) / 180
  let land = ''
  let sea = ''
  for (let py = -R; py <= R; py += step)
    for (let px = -R; px <= R; px += step) {
      const d = px * px + py * py
      if (d > R * R) continue
      const nx = px / R
      const ny = -py / R
      const nz = Math.sqrt(1 - nx * nx - ny * ny)
      const gy = ny * Math.cos(tilt) + nz * Math.sin(tilt)
      const gz = -ny * Math.sin(tilt) + nz * Math.cos(tilt)
      const lat = (Math.asin(Math.max(-1, Math.min(1, gy))) * 180) / Math.PI
      const lon = (Math.atan2(nx, gz) * 180) / Math.PI + lon0
      const x = Math.round(px + R)
      const y = Math.round(py + R)
      if (isLand(lon, lat)) land += `M${x} ${y}h3v3h-3z`
      else if ((px / step + py / step) % 2 === 0) sea += `M${x} ${y}h2v2h-2z`
    }
  const rim = `M${R + R * Math.cos(-1.35)} ${R + R * Math.sin(-1.35)}A${R} ${R} 0 0 1 ${R + R * Math.cos(0.15)} ${R + R * Math.sin(0.15)}`
  return (
    `<svg viewBox="-4 -4 ${2 * R + 8} ${2 * R + 8}" width="100%" aria-hidden="true">` +
    `<path d="${sea}" fill="#F4F3F0" fill-opacity="0.12"/>` +
    `<path d="${land}" fill="#F4F3F0" fill-opacity="0.45"/>` +
    `<path d="${rim}" fill="none" stroke="#EC6A23" stroke-width="3" stroke-opacity="0.85"/>` +
    `</svg>`
  )
}
