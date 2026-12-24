// Rechnet die Bilder der Terrasse (src/Terrace.tsx): Ferne und Brüstung, je Tageszeit und Jahreszeit.
// npm run terrace                          alles (rund zwei Minuten)
// npm run terrace -- 2 day,night winter    Auflösung, Tageszeiten, Jahreszeiten; „dunst" als viertes auch Dunst und Korn
import { createRequire } from 'node:module'
const sharp = createRequire(process.cwd() + '/package.json')('sharp')
const W = 402, H = 452
const S = +(process.argv[2] ?? 2)
const TIMES = (process.argv[3] ?? 'dawn,day,night').split(',')
const YEAR = (process.argv[4] ?? 'gruen,herbst,winter').split(',')
const OUT = 'src/images/terrasse/'
const PW = W * S, PH = H * S

// ---------- Helfer
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
const css = (c) => `rgb(${c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255)).join(' ')})`
const mix = (a, b, t) => a + (b - a) * t
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const ss = (a, b, v) => { const t = cl((v - a) / (b - a)); return t * t * (3 - 2 * t) }
const hash = (x, y) => { let v = (Math.imul(x, 0x9e3779b1) + Math.imul(y, 0x85ebca77)) >>> 0; v = Math.imul(v ^ (v >>> 16), 0x7feb352d) >>> 0; v = Math.imul(v ^ (v >>> 15), 0x846ca68b) >>> 0; return ((v ^ (v >>> 16)) >>> 0) / 2 ** 32 }
const GX = [], GY = []
for (let i = 0; i < 256; i++) { const a = (i / 256) * Math.PI * 2; GX.push(Math.cos(a)); GY.push(Math.sin(a)) }
/** Rauschen, rund -1 bis 1 */
function n2(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j
  const u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10)
  const d = (a, b) => { const k = (hash(i + a, j + b) * 256) | 0; return GX[k] * (f - a) + GY[k] * (g - b) }
  return 1.5 * mix(mix(d(0, 0), d(1, 0), u), mix(d(0, 1), d(1, 1), u), v)
}
function fbm(x, y, o = 4, g = 0.5) { let s = 0, a = 1, t = 0; for (let i = 0; i < o; i++) { s += a * n2(x, y); t += a; a *= g; x = x * 2.03 + 17.3; y = y * 2.03 + 9.1 } return s / t }
const dice = (seed) => { let k = 0; return () => hash(++k, seed) }
/** weiche Linie durch feste Punkte */
function curve(...p) {
  return (x) => {
    let i = 0; while (i < p.length - 2 && p[i + 1][0] < x) i++
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]
    const t = cl((x - b[0]) / (c[0] - b[0])), l = c[0] - b[0]
    const m = ((c[1] - a[1]) / (c[0] - a[0])) * l, n = ((d[1] - b[1]) / (d[0] - b[0])) * l
    const t2 = t * t, t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m + (3 * t2 - 2 * t3) * c[1] + (t3 - t2) * n
  }
}
const stops = (list) => { const s = list.map(([y, c]) => [y, hex(c)]); return (y) => { let i = 0; while (i < s.length - 2 && s[i + 1][0] < y) i++; const t = cl((y - s[i][0]) / (s[i + 1][0] - s[i][0])); return mix3(s[i][1], s[i + 1][1], t * t * (3 - 2 * t) * 0.5 + t * 0.5) } }
async function raster(svg) {
  const { data } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${PW}" height="${PH}" viewBox="0 0 ${W} ${H}">${svg}</svg>`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return data
}

// ---------- Die Landschaft: überall gleich, nur das Licht wechselt
const WATER = 277
const R = [
  { y: curve([-10, 194], [40, 189], [80, 199], [112, 204], [145, 197], [178, 189], [206, 192], [238, 185], [268, 188], [300, 184], [335, 191], [372, 184], [412, 189]), rough: 2.4, trees: 0, seed: 3 },
  { y: curve([-10, 198], [30, 207], [72, 217], [112, 222], [150, 216], [190, 211], [225, 215], [262, 207], [300, 204], [340, 197], [375, 189], [412, 179]), rough: 2.6, trees: 0.55, seed: 11 },
  { y: curve([-10, 211], [28, 219], [72, 233], [118, 243], [168, 238], [205, 229], [240, 232], [275, 239], [312, 230], [350, 215], [380, 210], [412, 199]), rough: 2.4, trees: 1.25, seed: 23 },
]
R.forEach((r) => { r.top = Float32Array.from({ length: PW }, (_, i) => { const x = i / S; return r.y(x) + fbm(x / 26, r.seed, 5, 0.55) * r.rough * 1.6 - Math.abs(n2(x / 60, r.seed + 5)) * r.rough - Math.max(0, n2(x / 1.15, r.seed)) * r.trees - Math.max(0, n2(x / 2.6, r.seed + 3)) * r.trees }) })
const HEAD_L = curve([-10, 229], [22, 232], [55, 243], [92, 257], [122, 268], [150, 277], [180, 280])
const HEAD_R = curve([205, 281], [232, 276], [262, 267], [300, 256], [342, 247], [380, 243], [412, 238])
const KNOLL = curve([-10, 329], [50, 321], [120, 314], [200, 311], [280, 313], [350, 319], [412, 326])
const SUN = [335, 167], MOON = [335, 122]

// ---------- Farben
const P = {
  dawn: {
    sky: [[0, '#d3b29d'], [50, '#dfbfa7'], [105, '#e9ceb3'], [155, '#efd4b3'], [195, '#f6e1c2'], [235, '#fceed7']],
    glow: { at: SUN, tone: '#ffe2ab', hot: '#ffefcb' },
    cloud: { lit: '#fff4e0', dark: '#d2a793', much: 0.95 },
    ridge: [['#cfb39e', '#f7e6cf'], ['#ada089', '#f1dfc7'], ['#83836a', '#e6d4b9']], relief: [0.2, 0.32, 0.4], sunny: '#ffe8c4', shady: '#73604c',
    wood: ['#46462f', '#70694a', '#b49e70'], mist: '#f7e4cb', rim: '#ffe4ba',
    lake: '#efdac1', lakeDeep: '#9d8c77', flash: '#fff5e0',
    moss: ['#6e6a42', '#978c57'], ground: ['#8d7452', '#b59a6e', '#d9bd8e'], blade: ['#5d5637', '#8d8150', '#d8b878'],
    stone: ['#987f67', '#d2bda3', '#f0dfc6'], face: ['#cab298', '#e8d8c2'], snow: ['#cbb2a0', '#efdcc9', '#fff4e5'],
    house: ['#a98a69', '#5b4838', '#ffe7b0'],
  },
  day: {
    sky: [[0, '#dfdccb'], [60, '#e7e2d2'], [115, '#efe8d9'], [165, '#f5eee0'], [205, '#f9f2e5'], [240, '#fbf5ea']],
    glow: { at: [40, 70], tone: '#fdf6e6', hot: '#fdf6e6' },
    cloud: { lit: '#fffbf3', dark: '#dcd8c8', much: 1 },
    ridge: [['#cacfb8', '#f3ecdc'], ['#b5bd9e', '#ede7d4'], ['#9ca782', '#e7e1ca']], relief: [0.2, 0.32, 0.4], sunny: '#f0e9ca', shady: '#5f7656',
    wood: ['#5a6b48', '#828f63', '#bbbf8c'], mist: '#f4eddd', rim: '#eee6c4',
    lake: '#e4e2cf', lakeDeep: '#a1a98c', flash: '#fdf8ec',
    moss: ['#7d8c5c', '#a3ac79'], ground: ['#8f9a6f', '#b1b688', '#d3d0a6'], blade: ['#66784c', '#8f9d66', '#c6c98f'],
    stone: ['#a8947a', '#dccdb6', '#ede2d0'], face: ['#d2c3ab', '#eadfce'], snow: ['#c6c6bd', '#ece7dc', '#fffdf8'],
    house: ['#b0926f', '#625041', '#5a4636'],
  },
  night: {
    sky: [[0, '#0f151b'], [70, '#16212a'], [130, '#213039'], [180, '#34454c'], [215, '#4c5c5e'], [245, '#65716b']],
    glow: { at: MOON, tone: '#a9b0a2', hot: '#f1e8cd' },
    cloud: { lit: '#6d7a78', dark: '#25323a', much: 0.75 },
    ridge: [['#38474d', '#66736f'], ['#29363c', '#566461'], ['#1d282d', '#475554']], relief: [0.22, 0.34, 0.42], sunny: '#8f9b93', shady: '#0e171c',
    wood: ['#0e1617', '#1b2827', '#3c4b44'], mist: '#62706a', rim: '#94a093',
    lake: '#3e4e55', lakeDeep: '#141d22', flash: '#e4dcc0',
    moss: ['#1a241e', '#2c392e'], ground: ['#141c1a', '#222d27', '#3a4739'], blade: ['#111917', '#29352b', '#5d6b56'],
    stone: ['#2a3130', '#555c57', '#7b8279'], face: ['#3b4340', '#161e1d'], snow: ['#4d5a60', '#83908f', '#b9c1b9'],
    house: ['#3a3a33', '#141a1a', '#ffe1a0'],
  },
}

const cssHex = (c) => '#' + c.map((v) => Math.round(cl(v) * 255).toString(16).padStart(2, '0')).join('')

/** Sommerwolken: Bänke aus Ballen, oben klar, unten im Dunst verlaufend */
const BANKS = [
  { base: 204, seed: 5, fade: 26, much: 0.9, puffs: [[-6, 186, 24], [18, 178, 21], [40, 184, 18], [60, 192, 14], [82, 197, 10]] },
  { base: 212, seed: 9, fade: 30, much: 1, puffs: [[196, 186, 15], [222, 176, 20], [250, 163, 25], [281, 153, 29], [313, 145, 31], [345, 153, 28], [374, 164, 25], [402, 172, 26], [240, 194, 20], [276, 188, 26], [314, 180, 28], [352, 184, 27], [390, 190, 24], [330, 128, 20], [298, 137, 19], [262, 172, 25], [358, 140, 18]] },
  { base: 126, seed: 14, fade: 11, much: 0.62, puffs: [[28, 121, 8], [42, 116, 11], [59, 114, 12], [76, 118, 9], [90, 122, 6]] },
]
function billow(x, y, bank) {
  const w = 5.5, wx = x + fbm(x / 21 + bank.seed, y / 19, 4, 0.55) * w * 1.6, wy = y + fbm(x / 21 + 40, y / 19 + bank.seed, 4, 0.55) * w * 1.6
  let best = -9, lam = 0, sum = 0
  for (const [cx, cy, r] of bank.puffs) {
    const nx = (wx - cx) / r, ny = (wy - cy) / r, m = 1 - Math.hypot(nx, ny)
    const k = Math.exp(m * 9); sum += k; lam += k * (-nx * 0.55 - ny * 0.85); if (m * r > best) best = m * r
  }
  return [ss(-0.4, 1.6, best) * (1 - ss(bank.base - bank.fade, bank.base + 2, y)) * bank.much, lam / sum]
}

// ---------- Wald auf den Landzungen: viele kleine Bäume, jeder mit heller Seite links
function forest(headland, x0, x1, seed, p0, near, winter, fall) {
  // Im Winter liegt auf der hellen Seite jedes Baums Schnee.
  const cold = (i, a) => cssHex(mix3(hex(p0.wood[i]), hex(p0.snow[2]), a))
  const p = winter ? { ...p0, wood: [cold(0, 0.06), cold(1, 0.42), cold(2, 0.7)] } : p0
  const r = dice(seed), out = []
  const list = []
  for (let x = x0; x < x1; x += 2.1) {
    const top = headland(x)
    for (let y = top; y < WATER + 0.5; y += 2.5) {
      const k = (y - top) / 40
      list.push([x + (r() - 0.5) * 4, y + (r() - 0.5) * 2.4, 1.9 + r() * 1.9 + near * 0.6 + k * 0.6, r(), y - top])
    }
  }
  list.sort((a, b) => a[1] - b[1])
  for (const [x, y, s, z, d] of list) {
    if (y + s * 0.4 > WATER + 1) continue
    const haze = cl(0.1 + 0.62 * ss(WATER - 26, WATER + 2, y) + 0.3 * ss(WATER - 16, WATER - 3, y)) * 0.86
    const tone = (c) => css(mix3(hex(c), hex(p.mist), haze))
    const group = n2(x / 26 + seed, y / 14)
    // Im Herbst stehen zwischen den Fichten Laubbäume in Ocker und Kupfer.
    const gold = fall && z * 0.75 + group * 0.62 < 0.36
    if (gold) {
      const w = s * (1.05 + z * 0.3), h = s * 1.2, hue = r(), f1 = (v) => v.toFixed(2)
      const leaf = mix3(hex(fall[0]), hex(fall[1]), hue)
      out.push(`<ellipse cx="${f1(x)}" cy="${f1(y - s * 0.3)}" rx="${f1(w)}" ry="${f1(h)}" fill="${tone(cssHex(mix3(leaf, hex(p.wood[0]), 0.24)))}"/>`)
      out.push(`<ellipse cx="${f1(x - w * 0.18)}" cy="${f1(y - s * 0.52)}" rx="${f1(w * 0.76)}" ry="${f1(h * 0.7)}" fill="${tone(cssHex(leaf))}"/>`)
      out.push(`<ellipse cx="${f1(x - w * 0.34)}" cy="${f1(y - s * 0.84)}" rx="${f1(w * 0.42)}" ry="${f1(h * 0.36)}" fill="${tone(cssHex(mix3(leaf, hex(fall[2]), 0.6)))}" opacity="0.75"/>`)
      continue
    }
    if (z * 0.75 + group * 0.5 > 0.12) { // Fichten: zwei Töne, links das Licht, der Rand leicht gestuft
      const h = s * (2 + z * 1.5), w = s * 0.78, foot = y + s * 0.7, f1 = (v) => v.toFixed(2)
      let right = '', left = ''
      for (let k = 1; k <= 3; k++) { const yy = y - h + (h + s * 0.7) * k / 3, ww = w * k / 3; right += `L${f1(x + ww)} ${f1(yy)}L${f1(x + ww * 0.62)} ${f1(yy - 0.15)}`; left = `L${f1(x - ww * 0.62)} ${f1(yy - 0.15)}L${f1(x - ww)} ${f1(yy)}` + left }
      out.push(`<path d="M${f1(x)} ${f1(y - h)}${right}L${f1(x)} ${f1(foot)}${left}Z" fill="${tone(p.wood[0])}"/>`)
      out.push(`<path d="M${f1(x)} ${f1(y - h)}L${f1(x + w * 0.12)} ${f1(foot - 1)}${left}Z" fill="${tone(cssHex(mix3(hex(p.wood[1]), hex(p.wood[2]), z * 0.3)))}" opacity="0.85"/>`)
      continue
    }
    const w = s * (0.95 + z * 0.35)
    out.push(`<ellipse cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" rx="${w.toFixed(2)}" ry="${s.toFixed(2)}" fill="${tone(p.wood[0])}"/>`)
    out.push(`<ellipse cx="${(x - w * 0.16).toFixed(2)}" cy="${(y - s * 0.24).toFixed(2)}" rx="${(w * 0.76).toFixed(2)}" ry="${(s * 0.66).toFixed(2)}" fill="${tone(p.wood[1])}"/>`)
    if (z > 0.3) out.push(`<ellipse cx="${(x - w * 0.32).toFixed(2)}" cy="${(y - s * 0.46).toFixed(2)}" rx="${(w * 0.42).toFixed(2)}" ry="${(s * 0.32).toFixed(2)}" fill="${tone(p.wood[2])}" opacity="0.6"/>`)
  }
  return out.join('')
}

/** Gräser: schmale, gebogene Halme in Büscheln */
function grass(p, seed, spots) {
  const r = dice(seed), out = []
  for (const [cx, cy, many, high, spread] of spots) for (let i = 0; i < many; i++) {
    const x = cx + (r() + r() - 1) * spread, y = cy + r() * 3
    const h = high * (0.4 + 0.75 * r()), lean = (r() - 0.4) * h * 0.95, w = 0.28 + r() * 0.36
    const tone = r()
    const tx = x + lean, ty = y - h, mx = x + lean * 0.25, my = y - h * 0.62
    out.push(`<path d="M${(x - w).toFixed(2)} ${y.toFixed(2)}Q${(mx - w * 0.7).toFixed(2)} ${my.toFixed(2)} ${tx.toFixed(2)} ${ty.toFixed(2)}Q${(mx + w * 0.7).toFixed(2)} ${my.toFixed(2)} ${(x + w).toFixed(2)} ${y.toFixed(2)}Z" fill="${p.blade[tone < 0.4 ? 0 : tone < 0.82 ? 1 : 2]}"/>`)
  }
  return out.join('')
}

/** Kurze Grasbüschel auf der Kuppe, von hinten nach vorn größer */
function tufts(p, seed) {
  const r = dice(seed), out = []
  for (let k = 0; k < 420; k++) {
    const y = 316 + r() ** 0.8 * 64, x = r() * W, h = 1.2 + (y - 314) / 64 * 3.4, tone = p.moss[r() < 0.5 ? 0 : 1]
    for (let i = -1; i < 2; i++) out.push(`<path d="M${(x + i * h * 0.3).toFixed(2)} ${y.toFixed(2)}q${(i * h * 0.12).toFixed(2)} ${(-h * 0.5).toFixed(2)} ${(i * h * 0.4 + h * 0.12).toFixed(2)} ${(-h * (1 - Math.abs(i) * 0.25)).toFixed(2)}" stroke="${tone}" stroke-width="${(0.35 + h * 0.07).toFixed(2)}" stroke-linecap="round" fill="none" opacity="0.75"/>`)
  }
  return out.join('')
}

const over = (buf, o, r, g, b, a) => { buf[o] += (r - buf[o]) * a; buf[o + 1] += (g - buf[o + 1]) * a; buf[o + 2] += (b - buf[o + 2]) * a }

/** Der Herbst färbt Hänge, Gras und Laubbäume wärmer. */
const FALL = { dawn: ['#9a7046', '#b68f58', '#e3c391'], day: ['#b08655', '#c2a567', '#e3d09d'], night: ['#3a3129', '#4c4534', '#7e7559'] }
function inYear(time, year) {
  const p = P[time]
  if (year !== 'herbst') return p
  const warm = (c, a) => cssHex(mix3(hex(c), hex(FALL[time][1]), a)), a = { dawn: 0.14, day: 0.24, night: 0.2 }[time]
  return { ...p, ridge: p.ridge.map(([c, m], q) => [warm(c, a * (0.5 + q * 0.4)), m]), moss: p.moss.map((c) => warm(c, a * 1.5)), ground: p.ground.map((c) => warm(c, a * 1.1)), blade: p.blade.map((c) => warm(c, a * 2)) }
}

/** Weichzeichner über alle Zeilen bis high */
function gauss(d, ch, high, sigma) {
  const n = Math.ceil(sigma * 2.6), w = Array.from({ length: 2 * n + 1 }, (_, i) => Math.exp(-((i - n) ** 2) / (2 * sigma * sigma))), sum = w.reduce((a, b) => a + b), t = new Float32Array(PW * high * ch)
  for (let j = 0; j < high; j++) for (let i = 0; i < PW; i++) for (let k = 0; k < ch; k++) { let v = 0; for (let m = -n; m <= n; m++) v += w[m + n] * d[(j * PW + Math.max(0, Math.min(PW - 1, i + m))) * ch + k]; t[(j * PW + i) * ch + k] = v / sum }
  for (let j = 0; j < high; j++) for (let i = 0; i < PW; i++) for (let k = 0; k < ch; k++) { let v = 0; for (let m = -n; m <= n; m++) v += w[m + n] * t[(Math.max(0, Math.min(high - 1, j + m)) * PW + i) * ch + k]; d[(j * PW + i) * ch + k] = v / sum }
}
function soften(buf, high, sigma, much) {
  const b = buf.slice(0, PW * high * 3); gauss(b, 3, high, sigma)
  for (let j = 0; j < high; j++) { const a = much(j / S); if (a > 0) for (let q = j * PW * 3; q < (j + 1) * PW * 3; q++) buf[q] += (b[q] - buf[q]) * a }
}
/** Wipfel von Fichten, die unterhalb der Terrasse stehen: Man schaut von oben auf den See. */
function wipfel(p, winter) {
  const out = [], f = (v) => v.toFixed(2)
  const one = (x, top, wide, seed, far) => {
    const r = dice(seed), high = 340 - top, haze = (h, a = far) => css(mix3(hex(h), hex(p.lake), a)), w = (g) => wide * (0.05 + 0.95 * g ** 0.8)
    out.push(`<path d="M${f(x)} ${f(top - 4)}L${f(x + w(0.5) * 0.55)} ${f(top + high * 0.5)}L${f(x + w(1) * 0.62)} 340H${f(x - w(1) * 0.62)}L${f(x - w(0.5) * 0.55)} ${f(top + high * 0.5)}Z" fill="${haze(p.wood[0])}"/>`)
    for (let y = top - 2; y < 338; y += 0.62 + (y - top) / high * 0.5) for (const side of r() < 0.5 ? [-1, 1] : [1, -1]) {
      const g = cl((y - top) / high), len = w(g) * (0.45 + 0.75 * r() ** 1.3), fall = len * (0.34 + 0.2 * r()), sx = x + side * len * 0.15 * r(), t = r()
      const tone = t < 0.5 ? p.wood[0] : t < (side < 0 ? 0.72 : 0.92) ? p.wood[1] : p.wood[2]
      const d = `M${f(sx)} ${f(y)}Q${f(sx + side * len * 0.55)} ${f(y + fall * 0.25)} ${f(sx + side * len)} ${f(y + fall)}`
      out.push(`<path d="${d}" stroke="${haze(tone, far * (0.9 + t * 0.2))}" stroke-width="${f(0.7 + g * 1.1)}" stroke-linecap="round" fill="none"/>`)
      if (winter && r() < (side < 0 ? 0.4 : 0.2)) out.push(`<path d="${d}" transform="translate(0 ${f(-0.35 - g * 0.3)})" stroke="${haze(p.snow[side < 0 ? 2 : 1], far * 0.6)}" stroke-width="${f(0.55 + g * 0.8)}" stroke-linecap="round" fill="none" opacity="0.66"/>`)
    }
  }
  one(66, 305, 11, 71, 0.45); one(35, 296, 15, 12, 0.28); one(4, 280, 22, 33, 0.12)
  one(372, 306, 11, 54, 0.45); one(400, 288, 19, 95, 0.16)
  return out.join('')
}

async function hinten(time, year) {
  const winter = year === 'winter', fall = year === 'herbst' ? FALL[time] : null
  const p = inYear(time, year), night = time === 'night', dawn = time === 'dawn'
  const buf = new Float32Array(PW * PH * 3)
  const sky = stops(p.sky), glow = hex(p.glow.tone), hot = hex(p.glow.hot), [gx, gy] = p.glow.at
  const lit = hex(p.cloud.lit), dim = hex(p.cloud.dark)
  const last = Math.ceil(340 * S)
  // Himmel
  const horizon = WATER * S
  for (let j = 0; j < horizon; j++) for (let i = 0; i < PW; i++) {
    const x = i / S, y = j / S, o = (j * PW + i) * 3
    let c = sky(y + n2(x / 90, y / 60) * 5)
    const dx = x - gx, dy = (y - gy) * (dawn ? 1.35 : 1), d = Math.hypot(dx, dy)
    if (dawn) { c = mix3(c, glow, 0.85 * Math.exp(-d / 58)); c = mix3(c, hot, 0.55 * Math.exp(-((d / 22) ** 2))) }
    else if (night) { c = mix3(c, glow, 0.62 * Math.exp(-Math.max(0, d - 20) / 40)); c = mix3(c, hot, 0.34 * Math.exp(-Math.max(0, d - 25) / 7)) }
    else c = mix3(c, glow, 0.55 * Math.exp(-d / 130))
    // Wolken: lange, flache Bänke, unten weich, oben klarer
    const warp = fbm(x / 95 + 3, y / 44, 3) * 26
    const cy = y + warp * 0.35
    const bank = (yy) => fbm((x + warp) / (dawn ? 150 : 120) + 7.7, yy / (dawn ? 21 : night ? 22 : 30) + (dawn ? 2.1 : 5.4), 5, 0.46)
    const env = dawn ? ss(62, 95, y) * (1 - ss(168, 200, y)) : night ? ss(105, 150, y) * (1 - ss(196, 220, y)) : ss(58, 110, y) * (1 - ss(180, 214, y))
    const v = bank(cy), cover = ss(dawn ? -0.02 : 0, 0.5, v) * env * p.cloud.much * (time === 'day' ? 0.5 : 1)
    if (cover > 0.002) {
      const below = bank(cy + (dawn ? 3.6 : -4.5))
      const l = cl(0.5 + (v - below) * 2.6 + (dawn ? 0.3 * Math.exp(-d / 90) : 0.12))
      const t = mix3(dim, lit, l)
      c = mix3(c, t, cover * (dawn ? 0.72 : night ? 0.55 : 0.85))
    }
    if (time === 'day') for (const b of [BANKS[2], BANKS[1], BANKS[0]]) {
      const [a, lam] = billow(x, y, b)
      if (a > 0.002) c = mix3(c, mix3(hex('#dcdccc'), hex('#fffcf5'), ss(-0.55, 0.45, lam + fbm(x / 14, y / 11 + b.seed, 3) * 0.35)), a * 0.94)
    }
    if (night) { // Mond mit zarten Flecken
      const m = Math.hypot(x - gx, y - gy), rad = 25.5
      const disc = 1 - ss(rad - 0.7 / S, rad + 0.7 / S, m)
      if (disc > 0) { const spot = ss(0.02, 0.4, fbm(x / 15 + 4, y / 15 + 8, 4)); const edge = ss(rad * 0.4, rad, m); c = mix3(c, mix3(mix3(hex('#fbf3dc'), hex('#dcd2b8'), spot * 0.6), hex('#e6dabb'), edge * 0.35), disc) }
    }
    if (dawn) { const m = Math.hypot(x - gx, y - gy); c = mix3(c, mix3(hex('#fffef6'), hex('#fff8e0'), ss(6, 14, m)), 1 - ss(13.2, 14, m)) }
    buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]
  }
  if (night) { // wenige Sterne
    const r = dice(77)
    for (let k = 0; k < 46; k++) {
      const x = r() * W, y = 8 + r() ** 1.3 * 165, big = r() ** 5, a = (0.25 + 0.6 * r()) * (1 - ss(110, 185, y)), rad = 0.45 + big * 0.75
      if (Math.hypot(x - MOON[0], y - MOON[1]) < 46) continue
      if (y > 14 && y < 62 && (x < 206 || x > 322)) continue // dort stehen Datum und Flamme
      for (let j = Math.max(0, Math.floor((y - 3) * S)); j < (y + 3) * S; j++) for (let i = Math.max(0, Math.floor((x - 3) * S)); i < Math.min(PW, (x + 3) * S); i++) {
        const d = Math.hypot(i / S - x, j / S - y); over(buf, (j * PW + i) * 3, 1, 0.965, 0.88, a * Math.exp(-((d / rad) ** 2)))
      }
    }
  }
  // Drei Bergketten im Dunst
  const sunny = hex(p.sunny), shady = hex(p.shady), rim = hex(p.rim), snow = p.snow.map(hex)
  R.forEach((r, q) => {
    const crest = hex(p.ridge[q][0]), mist = hex(p.ridge[q][1]), deep = [44, 48, 44][q]
    for (let i = 0; i < PW; i++) {
      const x = i / S, top = r.top[i]
      const near = Math.exp(-Math.abs(x - gx) / 70)
      for (let j = Math.max(0, Math.floor(top * S) - 1); j < horizon; j++) {
        const y = j / S, d = y - top, a = ss(-0.6 / S, 0.6 / S, d), o = (j * PW + i) * 3
        const wisp = fbm(x / 70 + q * 9, y / 22 + q * 5, 3) * 0.3
        const t = cl(d / deep + wisp * ss(4, 22, d)), fog = 1 - (1 - t) ** 1.7
        let c = mix3(crest, mist, fog)
        // Die Hänge bleiben ruhig: am Kamm satter Ton, darunter nur ein Hauch von Licht und Schatten
        const l = ss(-0.5, 0.5, fbm(x / 30 + d * 0.02 + q * 7, d / 26 + q * 3, 3, 0.45)), f = p.relief[q] * (1 - fog)
        c = mix3(c, shady, f * 0.72)
        c = mix3(c, sunny, f * 0.5 * l * ss(3, 14, d))
        if (winter) { // Schnee auf den Höhen, unten ausgefranst
          const line = [12, 11, 9][q] + fbm(x / 17 + q * 5, 1.5, 3) * 15 + fbm(x / 4.2 + q * 9, d / 9, 3) * 9
          c = mix3(c, mix3(snow[1], snow[2], 0.35 + 0.65 * l), (1 - ss(line - 3.5, line + 5, d)) * [0.7, 0.6, 0.42][q])
        }
        if (dawn) c = mix3(c, hex('#fff0cb'), [0.55, 0.42, 0.26][q] * near * Math.exp(-d / 40)) // Gegenlicht löst die Kämme auf
        if (night) c = mix3(c, rim, 0.22 * near * Math.exp(-d / 2.2))
        over(buf, o, c[0], c[1], c[2], a)
      }
    }
  })
  // Landzungen mit Wald, davor Dunst über dem Ufer
  const woods = await raster(forest(HEAD_R, 236, 412, 501, p, 0, winter, fall) + forest(HEAD_L, -8, 146, 907, p, 0.3, winter, fall))
  const mist = hex(p.mist)
  for (let j = 0; j < horizon; j++) for (let i = 0; i < PW; i++) {
    const o = (j * PW + i) * 3, w = (j * PW + i) * 4, a = woods[w + 3] / 255
    if (a > 0) {
      let c = [woods[w] / 255, woods[w + 1] / 255, woods[w + 2] / 255]
      if (dawn) c = mix3(c, hex('#ffe0ae'), 0.38 * Math.exp(-Math.abs(i / S - gx) / 60))
      over(buf, o, c[0], c[1], c[2], a)
    }
    const x = i / S, y = j / S
    const band = ss(WATER - 20, WATER - 1, y + fbm(x / 60 + 2, y / 14, 3) * 14)
    const warm = dawn ? mix3(mist, hex('#fff0cc'), 0.8 * Math.exp(-Math.abs(x - gx) / 60)) : mist
    over(buf, o, warm[0], warm[1], warm[2], band * 0.6)
  }
  // Ein kleines Haus am Ufer gegenüber mit Steg: Es sagt, wie weit weg das alles ist. Abends brennt Licht.
  {
    const [wall, roof, pane] = p.house, X = 96, Y = WATER - 1.2, f = (v) => v.toFixed(2), dark = cssHex(mix3(hex(wall), hex(roof), 0.42))
    const kalt = winter ? cssHex(hex(p.snow[2])) : null
    const lampe = night ? `<radialGradient id="g"><stop offset="0" stop-color="${pane}" stop-opacity="0.62"/><stop offset="1" stop-color="${pane}" stop-opacity="0"/></radialGradient><ellipse cx="${X + 3}" cy="${Y - 2.6}" rx="13" ry="8" fill="url(#g)"/>` : ''
    const haus = await raster(`<g>${lampe}
      <rect x="${X}" y="${f(Y - 5.2)}" width="13" height="5.4" fill="${wall}"/><path d="M${X - 5.2} ${f(Y - 5.2)}L${X - 2.6} ${f(Y - 9.6)}L${X} ${f(Y - 5.2)}V${f(Y + 0.2)}H${X - 5.2}Z" fill="${dark}"/>
      <path d="M${X - 6.2} ${f(Y - 4.6)}L${X - 2.6} ${f(Y - 10.4)}H${X + 11}L${X + 14.2} ${f(Y - 4.9)}H${X + 0.4}L${X - 2.6} ${f(Y - 9.5)}L${X - 5.6} ${f(Y - 4.6)}Z" fill="${kalt ?? roof}"/>
      <rect x="${X + 7.6}" y="${f(Y - 12)}" width="1.5" height="3" fill="${roof}"/>
      <rect x="${X + 1.8}" y="${f(Y - 3.9)}" width="2.1" height="2.6" fill="${pane}"/><rect x="${X + 5.2}" y="${f(Y - 3.9)}" width="2.1" height="2.6" fill="${pane}"/><rect x="${X + 9}" y="${f(Y - 3.9)}" width="2.1" height="3.9" fill="${night ? pane : roof}" opacity="${night ? 0.8 : 0.7}"/>
      <path d="M${X + 13} ${f(Y + 0.6)}H${X + 33}" stroke="${cssHex(mix3(hex(roof), hex(p.lakeDeep), 0.25))}" stroke-width="0.8"/></g>`)
    for (let j = Math.floor((WATER - 20) * S); j < horizon; j++) for (let i = (X - 20) * S; i < (X + 40) * S; i++) {
      const w = (j * PW + i) * 4, a = haus[w + 3] / 255, o = (j * PW + i) * 3
      if (a > 0) { const c = mix3([haus[w] / 255 / 1, haus[w + 1] / 255, haus[w + 2] / 255], mist, night ? 0.02 : 0.12); over(buf, o, c[0], c[1], c[2], a) }
    }
  }
  // Der See spiegelt alles darüber
  const lake = hex(p.lake), deepC = hex(p.lakeDeep), flash = hex(p.flash)
  for (let j = Math.floor(horizon); j < last; j++) for (let i = 0; i < PW; i++) {
    const x = i / S, y = j / S, k = y - WATER, o = (j * PW + i) * 3
    const wx = n2(x / 16, y * 1.1) * k * 0.16, wy = n2(x / 34 + 9, y * 0.9) * k * 0.34
    // Das Wasser verwischt, was es spiegelt, vor allem in der Höhe.
    let c = [0, 0, 0]
    for (let n = 0; n < 14; n++) {
      const up = ((n + 0.5) / 14 - 0.5) * (2.5 + k * 0.42), side = (((n * 5) % 14) / 14 - 0.5) * (1.2 + k * 0.07)
      const sx = Math.max(0, Math.min(PW - 1, Math.round((x + wx + side) * S))), sy = Math.max(0, Math.min(Math.floor(horizon) - 1, Math.round((WATER - 0.6 - k * 1.7 - Math.abs(wy) + up) * S)))
      const m = (sy * PW + sx) * 3; c[0] += buf[m] / 14; c[1] += buf[m + 1] / 14; c[2] += buf[m + 2] / 14
    }
    c = mix3(c, lake, 0.34)
    c = mix3(c, deepC, 0.62 * ss(6, 48, k))
    const streak = ss(0.3, 0.62, fbm(x / 74 + 4, y / 2.6, 3)) * ss(1, 8, k)
    c = mix3(c, flash, streak * (night ? 0.1 : 0.3))
    if (dawn || night) { // Lichtweg unter Sonne und Mond
      const w = (dawn ? 9 : 6) + k * 0.55, g = Math.exp(-(((x - gx) / w) ** 2)), spark = ss(-0.12, 0.4, n2(x / 9 + 3, y * 0.85) + n2(x / 4, y * 1.6) * 0.45)
      c = mix3(c, flash, g * spark * (dawn ? 0.98 : 0.8))
    }
    c = mix3(c, mist, Math.exp(-k / 3.2) * 0.75)
    buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]
  }
  // Scharf ist nur der Baum: Alles jenseits der Brüstung liegt ein wenig weich dahinter.
  soften(buf, last, 0.75 * S, (y) => ss(166, 200, y) * 0.95)
  if (night) for (const [lx, wide] of [[98.9, 1.5], [102.3, 1.5], [106, 1.3]]) for (let j = Math.floor((WATER - 14) * S); j < (WATER + 26) * S; j++) for (let i = Math.floor((lx - 14) * S); i < (lx + 14) * S; i++) {
    // Die Fenster leuchten auch durch die Unschärfe, ihr Schein liegt auf dem Wasser.
    const x = i / S, y = j / S, k = y - WATER, lamp = hex(p.house[2]), o = (j * PW + i) * 3
    const a = k < 0 ? 0.95 * Math.exp(-(((x - lx) / wide) ** 2) - ((y - WATER + 3.7) / 1.7) ** 2) + 0.13 * Math.exp(-Math.hypot(x - lx, y - WATER + 3.7) / 5)
      : 0.5 * Math.exp(-(((x - lx - n2(y * 0.9, lx) * 1.4) / (wide + k * 0.03)) ** 2) - k / 11) * ss(0, 2, k) * ss(-0.5, 0.3, n2(x / 6, y * 1.1))
    over(buf, o, lamp[0], lamp[1], lamp[2], cl(a))
  }
  const tips = await raster(wipfel(p, winter, fall))
  const soft = new Float32Array(PW * last * 4)
  for (let q = 0; q < PW * last; q++) { const a = tips[q * 4 + 3] / 255; for (let k = 0; k < 3; k++) soft[q * 4 + k] = tips[q * 4 + k] / 255 * a; soft[q * 4 + 3] = a }
  gauss(soft, 4, last, 0.55 * S)
  for (let q = 0; q < PW * last; q++) { const a = soft[q * 4 + 3]; if (a > 0.003) for (let k = 0; k < 3; k++) buf[q * 3 + k] = buf[q * 3 + k] * (1 - a) + soft[q * 4 + k] }
  return { buf, high: last }
}

/** Vorn: die Brüstung einer Terrasse aus hellem Stein, von Rand zu Rand. Auf ihrer Vorderseite steht die Schrift. */
const BACK = 323, NOSE = 385, VP = [261, -19]
async function vorn(time, year) {
  const winter = year === 'winter', p = inYear(time, year), night = time === 'night', dawn = time === 'dawn'
  const from = Math.floor(286 * S), high = PH - from
  const buf = new Float32Array(PW * PH * 3), alpha = new Float32Array(PW * PH)
  const stone = p.stone.map(hex), snow = p.snow.map(hex), face = p.face.map(hex)
  // Im Herbst liegen ein paar Blätter auf dem Stein.
  const leaves = year === 'herbst' ? await raster(laub(time)) : null
  // Die Fugen laufen auf denselben Punkt zu wie die Kanten des Bretts.
  const joint = (x, y) => { let best = 9; for (const at of [372]) { const jx = y < NOSE ? at + (VP[0] - at) * ((NOSE - y) / (NOSE - VP[1])) : at; const d = x - jx; if (Math.abs(d) < Math.abs(best)) best = d } return best }
  for (let j = from; j < PH; j++) for (let i = 0; i < PW; i++) {
    const x = i / S, y = j / S, q = j * PW + i, o = q * 3
    const sx = x + fbm(x / 40, y / 11, 2) * 2
    // Schnee liegt hinten und an den Seiten, um das Brett ist gefegt.
    const swept = Math.hypot((x - 204) / 172, (y - 374) / 40) + fbm(x / 26 + 4, y / 9, 4, 0.5) * 0.17
    const lid = winter ? 2.3 + n2(x / 34, 3.3) * 0.9 + n2(x / 11, 8.1) * 0.35 : 0
    const back = BACK - lid
    let a = ss(-0.55 / S, 0.55 / S, y - back)
    // Oberseite: fein geschliffener Kalkstein, ruhige Wolken und wenige Poren
    const cloudy = fbm(sx / 62 + 3, y / 13 + 7, 4, 0.5), grain = fbm(x / 2.6, y / 1.1, 3, 0.6), vein = Math.abs(fbm(x / 120 + 11, y / 15 + 2, 4, 0.52) + 0.03)
    const light = night || dawn ? (x - 201) / 402 * 0.55 - (y - 350) / 260 : -(x - 201) / 402 * 0.5 + (y - 350) / 260
    let c = mix3(stone[1], stone[2], cl(0.5 + cloudy * 0.55 + grain * 0.14 + light))
    c = mix3(c, stone[0], (1 - ss(0, 0.02, vein)) * 0.13)
    const pore = n2(x / 1.7 + 50, y / 0.75); c = mix3(c, stone[0], ss(0.62, 0.8, pore) * ss(-0.1, 0.25, cloudy) * 0.4)
    // Der weiche Schatten von Schale und Brett, Licht von links vorn
    c = mix3(c, stone[0], 0.34 * Math.exp(-(((x - 212) / 128) ** 4) - ((y - 354) / 20) ** 2))
    c = mix3(c, stone[0], 0.3 * Math.exp(-(((x - 205) / 122) ** 6) - ((y - 374) / 7) ** 2))
    const jd = joint(x, y), groove = 1 - ss(0.35, 0.75, Math.abs(jd))
    c = mix3(c, stone[0], groove * 0.75); c = mix3(c, stone[2], (1 - ss(0.3, 0.7, Math.abs(jd - 1.1))) * 0.5)
    // Sonne und Mond legen einen Schein auf den Stein, dort, wo auch das Wasser glänzt.
    if (night || dawn) c = mix3(c, mix3(stone[2], hex(p.flash), dawn ? 0.55 : 0.3), (dawn ? 0.7 : 0.55) * Math.exp(-(((x - 335 - (y - BACK) * 0.12) / (34 + (y - BACK) * 0.5)) ** 2) - (y - BACK) / 46))
    // Hintere Kante fängt das Licht
    c = mix3(c, stone[2], 0.6 * Math.exp(-Math.max(0, y - BACK) / 1.1))
    if (leaves) { const m = q * 4, la = leaves[m + 3] / 255; if (la > 0) c = mix3(c, [leaves[m] / 255, leaves[m + 1] / 255, leaves[m + 2] / 255], la) }
    // Vorderseite mit runder Kante
    if (y > NOSE - 3) {
      const g = 1 - (1 - cl((y - NOSE) / 58)) ** 1.6
      let f = mix3(face[0], face[1], g)
      f = mix3(f, stone[0], (0.1 * (0.5 + cloudy) + ss(0.62, 0.8, pore) * 0.12) * (1 - g))
      f = mix3(f, stone[0], groove * 0.55 * (1 - ss(4, 30, y - NOSE)))
      f = mix3(f, night ? stone[0] : stone[0], 0.16 * Math.exp(-(((y - NOSE - 5) / 4) ** 2)))
      const r = ss(NOSE - 2.6, NOSE + 2.8, y)
      c = mix3(c, f, r)
      c = mix3(c, mix3(stone[2], [1, 0.985, 0.95], night ? 0.05 : 0.45), 0.72 * Math.exp(-(((y - NOSE + 0.5) / 1.25) ** 2)) * (1 - groove * 0.8))
    }
    if (winter) {
      const drape = NOSE + 1.5 + n2(x / 13, 5.5) * 2 + (ss(150, 200, Math.abs(x - 201)) - 0.5) * 3
      const on = ss(0.985, 1.03, swept) * (1 - ss(drape - 0.5, drape + 0.5, y))
      const near = ss(0.88, 1.0, swept) * (1 - ss(NOSE - 4, NOSE, y)); c = mix3(c, stone[0], near * 0.34 * (1 - on)) // Rand wirft Schatten
      const puff = fbm(x / 30 + 9, y / 9, 3) * 0.5
      let w = mix3(snow[1], snow[2], cl(0.72 + puff + (night || dawn ? (x - 201) / 700 : (201 - x) / 700)))
      w = mix3(w, snow[0], 0.62 * (1 - ss(0.99, 1.1, swept)))
      w = mix3(w, snow[0], 0.6 * ss(NOSE - 5, drape + 1, y))
      w = mix3(w, snow[2], 0.8 * Math.exp(-Math.max(0, y - back) / 1.6))
      c = mix3(c, w, on)
    }
    buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]; alpha[q] = a
  }
  return { buf, alpha, from, high }
}
function laub(time) {
  const tone = { dawn: ['#a5623a', '#c48a52', '#7d4a2e'], day: ['#a9643a', '#cb9356', '#7b4a2d'], night: ['#6d4a37', '#8d6a4c', '#3a2a22'] }[time]
  const lie = [[46, 349, 5, 20, 0], [63, 372, 6, -28, 1], [30, 366, 4.6, 64, 1], [347, 344, 4.8, -14, 0], [359, 367, 6, 38, 1], [338, 376, 5, -52, 0], [386, 353, 4.6, 8, 1]]
  return lie.map(([x, y, s, r, k]) => `<g transform="translate(${x} ${y}) scale(1 0.5) rotate(${r})"><path d="M${-s} 1.6Q0 ${-s * 0.52 + 1.6} ${s} 1.6Q0 ${s * 0.6 + 1.6} ${-s} 1.6Z" transform="translate(1 1)" fill="${tone[2]}" opacity="0.3"/><path d="M${-s} 0Q${-s * 0.2} ${-s * 0.62} ${s} 0Q${-s * 0.1} ${s * 0.6} ${-s} 0Z" fill="${tone[k]}" stroke="${tone[2]}" stroke-width="0.5"/><path d="M${-s * 1.3} 0.2L${s * 0.8} 0" stroke="${tone[2]}" stroke-width="0.5" fill="none"/></g>`).join('')
}

const tri = (i) => hash(i, 1) + hash(i, 2) - 1
async function save(name, { buf, alpha, from = 0, high }, quality) {
  const ch = alpha ? 4 : 3, out = Buffer.alloc(PW * high * ch)
  for (let q = 0; q < PW * high; q++) {
    const m = (q + from * PW) * 3
    for (let k = 0; k < 3; k++) out[q * ch + k] = Math.max(0, Math.min(255, Math.round(buf[m + k] * 255 + tri(q * 3 + k) * 1.3)))
    if (alpha) out[q * 4 + 3] = Math.round(alpha[q + from * PW] * 255)
  }
  const info = await sharp(out, { raw: { width: PW, height: high, channels: ch } }).webp({ quality, alphaQuality: 90, effort: 6, smartSubsample: true }).toFile(`${OUT}${name}.webp`)
  console.log(name, info.width + 'x' + info.height, Math.round(info.size / 1024) + ' kB')
}
const WAS = process.env.WAS ?? 'beide'
for (const y of YEAR) for (const t of TIMES) {
  if (WAS !== 'vorn') await save(`ferne-${t}-${y}`, await hinten(t, y), 94)
  if (WAS !== 'hinten') await save(`stein-${t}-${y}`, await vorn(t, y), 92)
}
if (process.argv[5] === 'dunst') {
  // Wandernder Dunst: nur Deckkraft, die Farbe kommt aus dem CSS
  const w = 640, h = 90, out = Buffer.alloc(w * h * 4, 255)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const v = fbm(i / 120, j / 17 + 3, 4, 0.5) + fbm(i / 44 + 8, j / 11, 3) * 0.3
    const env = Math.sin(Math.PI * cl((j + 0.5) / h)) ** 1.6 * ss(0, 70, i) * ss(w, w - 70, i)
    out[(j * w + i) * 4 + 3] = Math.round(255 * cl(ss(-0.25, 0.6, v) * env))
  }
  await sharp(out, { raw: { width: w, height: h, channels: 4 } }).webp({ quality: 50, alphaQuality: 80 }).toFile(OUT + 'dunst.webp')
  // Papierkorn
  const g = 192, k = Buffer.alloc(g * g * 4)
  for (let q = 0; q < g * g; q++) { const v = tri(q + 9e6); k.set(v > 0 ? [255, 250, 240, v * 9] : [60, 35, 20, -v * 10], q * 4) }
  await sharp(k, { raw: { width: g, height: g, channels: 4 } }).png({ compressionLevel: 9 }).toFile(OUT + 'korn.png')
}
