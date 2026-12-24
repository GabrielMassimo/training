// Rechnet die Bilder der Terrasse (src/Terrace.tsx) aus festen Zahlen: Himmel, Sonne und Mond, die Landschaft je
// Tageszeit und Jahreszeit, die steinerne Brüstung mit Schnee und Laub, dazu Dunst, Glanz und Korn.
// npm run terrace                        alles (eine bis drei Minuten)
// npm run terrace -- land-day himmel     nur Bilder, deren Name so beginnt
// OUT=<Ordner>/ davor schreibt woandershin, zum Ausprobieren. Alle Bilder zusammen sollen unter 1 MB bleiben.
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
const sharp = createRequire(process.cwd() + '/package.json')('sharp')
sharp.concurrency(1)
const OUT = process.env.OUT ?? 'src/images/terrasse/'

// ---------- Zahlen und Rauschen
const mix = (a, b, t) => a + (b - a) * t
const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const ss = (a, b, v) => { const t = cl((v - a) / (b - a)); return t * t * (3 - 2 * t) }
const fract = (v) => v - Math.floor(v)
const hash = (x, y) => { let v = (Math.imul(x, 0x9e3779b1) + Math.imul(y, 0x85ebca77)) >>> 0; v = Math.imul(v ^ (v >>> 16), 0x7feb352d) >>> 0; v = Math.imul(v ^ (v >>> 15), 0x846ca68b) >>> 0; return ((v ^ (v >>> 16)) >>> 0) / 2 ** 32 }
const dice = (seed) => { let k = 0; return () => hash(++k, seed) }
const GX = Float64Array.from({ length: 256 }, (_, i) => Math.cos((i / 128) * Math.PI)), GY = Float64Array.from({ length: 256 }, (_, i) => Math.sin((i / 128) * Math.PI))
const corner = (i, j, x, y) => { const k = (hash(i, j) * 256) | 0; return GX[k] * x + GY[k] * y }
/** Rauschen, rund -1 bis 1 */
function n2(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j
  const u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10)
  return 1.5 * mix(mix(corner(i, j, f, g), corner(i + 1, j, f - 1, g), u), mix(corner(i, j + 1, f, g - 1), corner(i + 1, j + 1, f - 1, g - 1), u), v)
}
function fbm(x, y, o = 4, g = 0.5) { let s = 0, a = 1, t = 0; for (let i = 0; i < o; i++) { s += a * n2(x, y); t += a; a *= g; const z = x * 1.62 - y * 1.22; y = x * 1.22 + y * 1.62 + 9.1; x = z + 17.3 } return s / t }
/** weiche Linie durch feste Punkte */
function curve(...p) {
  return (x) => {
    let i = 0; while (i < p.length - 2 && p[i + 1][0] < x) i++
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]
    const l = c[0] - b[0], t = cl((x - b[0]) / l), t2 = t * t, t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * ((c[1] - a[1]) / (c[0] - a[0])) * l + (3 * t2 - 2 * t3) * c[1] + (t3 - t2) * ((d[1] - b[1]) / (d[0] - b[0])) * l
  }
}

// ---------- Farben. Gemischt wird in OKLab: So wird ein Verlauf nirgends grau.
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const gam = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
function lab([r, g, b]) {
  r = lin(r); g = lin(g); b = lin(b)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
function rgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [gam(cl(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)), gam(cl(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)), gam(cl(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s))]
}
const hex = (h) => lab([1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255))
const css = (c) => `#${rgb(c).map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
/** Farbverlauf durch feste Stellen, weich ineinander */
function ramp(list) {
  const s = list.map(([y, c]) => [y, hex(c)]), L = [0, 1, 2].map((k) => curve(...s.map(([y, c]) => [y, c[k]])))
  return (y) => { const v = Math.max(s[0][0], Math.min(s.at(-1)[0], y)); return [L[0](v), L[1](v), L[2](v)] }
}

// ---------- Leinwand: Farben in OKLab, dazu Deckkraft
class Sheet {
  constructor(w, h, s) { this.w = w; this.h = h; this.s = s; this.pw = Math.round(w * s); this.ph = Math.round(h * s); this.c = new Float32Array(this.pw * this.ph * 3); this.a = new Float32Array(this.pw * this.ph) }
  /** f(x, y) gibt Farbe und Deckkraft, null lässt den Punkt frei */
  paint(f, y0 = 0, y1 = this.h) {
    for (let j = Math.max(0, Math.floor(y0 * this.s)); j < Math.min(this.ph, Math.ceil(y1 * this.s)); j++) for (let i = 0; i < this.pw; i++) {
      const v = f((i + 0.5) / this.s, (j + 0.5) / this.s, i, j); if (v) this.put(j * this.pw + i, v[0], v[1])
    }
  }
  put(q, c, a = 1) {
    if (a <= 0) return
    const b = this.a[q], n = a + b * (1 - a), t = a / n, o = q * 3
    this.c[o] += (c[0] - this.c[o]) * t; this.c[o + 1] += (c[1] - this.c[o + 1]) * t; this.c[o + 2] += (c[2] - this.c[o + 2]) * t; this.a[q] = n
  }
  at(q) { return [this.c[q * 3], this.c[q * 3 + 1], this.c[q * 3 + 2]] }
  /** Legt eine Zeichnung darüber */
  async draw(svg, tint) {
    const d = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${this.pw}" height="${this.ph}" viewBox="0 0 ${this.w} ${this.h}">${svg}</svg>`), { unlimited: true }).ensureAlpha().raw().toBuffer()
    for (let q = 0; q < this.pw * this.ph; q++) { const a = d[q * 4 + 3] / 255; if (a > 0) { let c = lab([d[q * 4] / 255, d[q * 4 + 1] / 255, d[q * 4 + 2] / 255]); if (tint) c = tint(c, ((q % this.pw) + 0.5) / this.s, (Math.floor(q / this.pw) + 0.5) / this.s); this.put(q, c, a) } }
  }
  async save(name, { quality, alpha = true, from = 0, dither = 1.2, alphaQuality = 100 }) {
    const j0 = Math.floor(from * this.s), ph = this.ph - j0, ch = alpha ? 4 : 3, out = Buffer.alloc(this.pw * ph * ch)
    for (let q = 0; q < this.pw * ph; q++) {
      const p = q + j0 * this.pw, c = rgb(this.at(p))
      for (let k = 0; k < 3; k++) out[q * ch + k] = Math.max(0, Math.min(255, Math.round(c[k] * 255 + (hash(p * 3 + k, 1) + hash(p * 3 + k, 2) - 1) * dither)))
      if (alpha) out[q * 4 + 3] = Math.round(cl(this.a[p]) * 255)
    }
    const info = await sharp(out, { raw: { width: this.pw, height: ph, channels: ch } }).webp({ quality, alphaQuality, effort: 6, smartSubsample: true, preset: 'drawing' }).toFile(`${OUT}${name}.webp`)
    return `${name} ${info.width}x${info.height} ${(info.size / 1024).toFixed(1)} kB`
  }
}
const f2 = (v) => v.toFixed(2)

// ---------- Der Ort: überall gleich, nur Licht und Jahreszeit wechseln. Maße in Punkten, der untere Rand liegt hinter
// der Brüstung (`.wn-ter-far` in src/walnut.css), sichtbar ist das Wasser bis rund 394.
const W = 440, H = 410, SKY = 290, WATER = 334, FROM = 196
/** Dort steht das Licht: Die Szene legt Sonne und Mond an diese Stelle über den Sattel im hinteren Kamm. */
const LX = 366
/**
 * Drei Ketten, jede mit eigenem Gang: hinten der Hauptgipfel links der Mitte mit dem Sattel rechts, davor ein Rücken,
 * der von links lang nach rechts ausläuft, vorn einer, der von rechts nach links fällt. `x0` ist der Gipfel, von dem
 * die Rippen ausstrahlen, `rib` ihr Abstand, `tall` wie weit sie vortreten.
 */
const CREST = [
  { y: curve([-10, 234], [16, 233], [48, 241], [84, 243], [122, 229], [152, 218], [178, 224], [208, 232], [246, 237], [284, 245], [322, 251], [356, 253], [390, 246], [424, 233], [450, 228]), rough: 2.6, seed: 3, x0: 152, rib: 78, tall: 30 },
  { y: curve([-10, 246], [22, 238], [52, 236], [88, 245], [128, 256], [176, 262], [226, 267], [276, 271], [326, 275], [380, 273], [450, 264]), rough: 2.4, seed: 11, x0: 46, rib: 66, tall: 26 },
  { y: curve([-10, 288], [40, 292], [90, 295], [142, 294], [196, 290], [246, 286], [292, 282], [334, 275], [372, 262], [410, 248], [450, 241]), rough: 2.1, seed: 23, x0: 440, rib: 58, tall: 22 },
]
const crestOf = (r, x) => r.y(x) + fbm(x / 26, r.seed, 5, 0.55) * r.rough * 1.4 + (Math.abs(n2(x / 44, r.seed + 5)) + 0.5 * Math.abs(n2(x / 19, r.seed + 9)) - 0.4) * r.rough * 1.5
/**
 * Ein Bergrücken als Gelände: Vom Kamm laufen Rippen herunter, dazwischen liegen Mulden. Es steht für jeden Bildpunkt
 * fest, welche Stelle man sieht, wie das Licht darauf fällt (`light`) und wie steil es dort ist (`steep`).
 */
function relief(r, pw, ph, s, side) {
  const NV = 180, LONG = 130, foot = WATER + 4, E = new Float32Array(pw * NV), top = new Float32Array(pw), sun = side < 0 ? [-0.7, 0.55, 0.42] : [0.78, 0.55, 0.16]
  for (let i = 0; i < pw; i++) {
    const x = (i + 0.5) / s, high = foot - r.y(x), notch = r.y(x) - crestOf(r, x)
    for (let k = 0; k < NV; k++) {
      const v = k / (NV - 1), z = v * LONG, u = r.x0 + (x - r.x0) / (1 + v * 0.9) + fbm(x / 70 + r.seed, z / 55, 2) * 16
      let rib = 0, a = 1, near = 1, l = r.rib
      for (let o = 0; o < 4; o++) { const n = (1 - Math.abs(n2(u / l + r.seed * 3 + o * 7, z / (l * 1.5) + o * 4)) * 1.5) ** 2; rib += n * a * near; near = cl(n * 1.3); a *= 0.42; l *= 0.47 }
      // Die Zacken gehören nur dem Kamm, sonst zögen sie sich als Streifen den Hang hinunter.
      E[k * pw + i] = high * (1 - v) ** 1.12 + notch * (1 - ss(0, 0.07, v)) + r.tall * cl(high / 66) * (rib - 0.72) * ss(0, 0.26, v) * (1 - v) ** 0.5
    }
  }
  const at = (i, k) => E[Math.max(0, Math.min(NV - 1, k)) * pw + Math.max(0, Math.min(pw - 1, i))], e = Math.round(1.1 * s), dz = LONG / (NV - 1)
  const light = new Float32Array(pw * ph), steep = new Float32Array(pw * ph)
  for (let i = 0; i < pw; i++) {
    let low = ph // so weit hinauf ist die Spalte schon verdeckt
    for (let k = NV - 1; k >= 0; k--) {
      const y = (foot - at(i, k)) * s; if (y >= low) continue
      const gx = (at(i + e, k) - at(i - e, k)) / ((2 * e) / s), gz = (at(i, k + 2) - at(i, k - 2)) / (4 * dz), n = Math.hypot(gx, gz, 1), l = (-gx * sun[0] + sun[1] - gz * sun[2]) / n
      for (let j = Math.max(0, Math.ceil(y - 0.5)); j < low && j < ph; j++) { const q = j * pw + i; light[q] = l; steep[q] = Math.hypot(gx, gz) }
      low = Math.max(0, Math.ceil(y - 0.5)); top[i] = y / s
    }
  }
  return { top, light: blur(light, pw, ph, 1, 0.8 * s), steep: blur(steep, pw, ph, 1, 0.8 * s) }
}
const LAND_L = curve([-10, 288], [24, 291], [70, 304], [112, 317], [150, 327], [184, 333], [200, 335])
const LAND_R = curve([236, 335], [262, 331], [300, 322], [340, 312], [384, 303], [450, 294])

const LIGHT = {
  day: {
    sky: [[0, '#c2cfc5'], [40, '#ccd7ca'], [95, '#dce2d2'], [150, '#ebe9d9'], [200, '#f6eedc'], [245, '#fbf0dc'], [300, '#f8ecd6']],
    ridge: [
      { crest: '#a9b9ad', mist: '#ebe9da', lit: '#d8d9c1', shade: '#96a99f' },
      { crest: '#91a78e', mist: '#e6e8d5', lit: '#c6caa2', shade: '#7e9780' },
      { crest: '#839b76', mist: '#e5e7d2', lit: '#bfc592', shade: '#718a69' },
    ],
    side: -1, mist: '#f3eedd', pool: '#f7f1e2',
    wood: ['#384f3b', '#546d48', '#84985e', '#bec082'], bush: ['#46634a', '#6d8a57', '#99aa68', '#cdcc8f'], ground: ['#8ea363', '#c0c384'], beach: '#dccfae',
    lake: { far: '#ecebdc', near: '#a5b59d', deep: '#8a9f86', light: '#faf6e7' },
    house: { wall: '#a38a6b', side: '#7e6851', roof: '#665850', pane: '#4b4038', line: '#51423a' },
    snow: ['#b2bfbf', '#e2e6e0', '#fffcf4'],
  },
  dawn: {
    sky: [[0, '#b6aebf'], [36, '#c4b0bd'], [85, '#dcb7b4'], [135, '#efc3a9'], [185, '#f9d5a8'], [230, '#fee6b9'], [300, '#fbdcb4']],
    ridge: [
      { crest: '#bd9fab', mist: '#f8dcc0', lit: '#f6cba6', shade: '#a78fa8' },
      { crest: '#9a8396', mist: '#f0ceb2', lit: '#e0ae8c', shade: '#81728c' },
      { crest: '#756a76', mist: '#e6bf9f', lit: '#b18b73', shade: '#5f5a6e' },
    ],
    side: 1, mist: '#fbe0c2', pool: '#fde8cb',
    wood: ['#3b3d44', '#5f554f', '#a07a57', '#f0bd82'], bush: ['#57504a', '#8d7450', '#c99c5f', '#f7cf90'], ground: ['#97835c', '#d8b07a'], beach: '#edcda4',
    lake: { far: '#fbdfc0', near: '#a992a0', deep: '#7c7389', light: '#ffeccb' },
    house: { wall: '#86634f', side: '#5d4841', roof: '#4b3e41', pane: '#ffd689', line: '#39292a' },
    snow: ['#a795ac', '#e6c9bf', '#fff1dc'],
  },
  night: {
    sky: [[0, '#0f1822'], [45, '#14212d'], [100, '#1d303d'], [160, '#2c4450'], [215, '#42595f'], [250, '#566a6b'], [300, '#566a6b']],
    ridge: [
      { crest: '#334854', mist: '#5f7376', lit: '#5a7076', shade: '#283b47' },
      { crest: '#273a45', mist: '#4d6166', lit: '#4b6065', shade: '#1c2d38' },
      { crest: '#192932', mist: '#3c5055', lit: '#39504f', shade: '#101e27' },
    ],
    side: 1, mist: '#556a6d', pool: '#61767a',
    wood: ['#0b161b', '#15262a', '#294043', '#6d8783'], bush: ['#122125', '#203535', '#3d5550', '#83998d'], ground: ['#1f3231', '#3b514b'], beach: '#51655f',
    lake: { far: '#546a70', near: '#1f313b', deep: '#13212a', light: '#cfd6c4' },
    house: { wall: '#3a3733', side: '#211f20', roof: '#151a1e', pane: '#ffd98c', line: '#0c1013' },
    snow: ['#3e5361', '#8198a0', '#d5ddd6'],
  },
}
/** Was die Jahreszeit ändert: die Farben des Laubs und des Bodens, die Berge bekommen einen Hauch davon */
const YEAR = {
  fruehling: {
    day: { bush: ['#56784c', '#84a05c', '#afbd72', '#dcdc9c'], ground: ['#9db06c', '#cfd290'], hill: ['#a9bb78', 0.14], bloom: ['#c39a98', '#e2c1ba', '#f3dcd3', '#fff4ec'] },
    dawn: { bush: ['#5f5a48', '#99844f', '#d3ab62', '#fbd993'], ground: ['#a39060', '#e2bd80'], hill: ['#c9a873', 0.1], bloom: ['#a77484', '#e0a5a0', '#fac9b6', '#ffead6'] },
    night: { bush: ['#14262a', '#263f3c', '#4a655a', '#90a899'], ground: ['#22383a', '#435b52'], hill: ['#3c5650', 0.1], bloom: ['#4b4a58', '#82808a', '#b9b0b0', '#e4dbd2'] },
  },
  gruen: { day: {}, dawn: {}, night: {} },
  herbst: {
    day: { bush: ['#7a4f3b', '#a5704d', '#c4955f', '#e2c48c'], gold: ['#85693f', '#b08c50', '#cfb06b', '#ebd69c'], ground: ['#b39a5d', '#dfc583'], hill: ['#c79a5c', 0.3] },
    dawn: { bush: ['#6d4242', '#b06543', '#e09353', '#ffcb86'], gold: ['#7a5a48', '#bb8a4d', '#eab865', '#ffe09b'], ground: ['#9c7a58', '#e0b078'], hill: ['#c98d62', 0.22] },
    night: { bush: ['#1f1d21', '#3b302f', '#604c3e', '#8c7558'], gold: ['#222321', '#423f34', '#696049', '#958a68'], ground: ['#272f2c', '#4a4f42'], hill: ['#5a5444', 0.22] },
  },
  winter: {
    day: { cold: ['#9eb0ae', '#ecece3', 0.6], wood: ['#33493f', '#4d6658', '#768d7e', '#a9b7a6'], lake: { far: '#e9ebe1', near: '#9bafa7', deep: '#7c948c', light: '#fbf8ee' }, snow: ['#afbec1', '#e0e6e2', '#fffdf7'] },
    dawn: { cold: ['#a793b0', '#f6dcc8', 0.4] },
    night: {},
  },
}
function toneOf(time, year) {
  const p = LIGHT[time], y = YEAR[year][time], to = (c, [h, a], k) => css(mix3(hex(c), hex(h), a * k))
  return { ...p, ...y, time, year, winter: year === 'winter', night: time === 'night', dawn: time === 'dawn', ridge: y.cold ? p.ridge.map((r) => ({ crest: css(mix3(hex(r.crest), hex(y.cold[0]), y.cold[2])), mist: css(mix3(hex(r.mist), hex(y.cold[1]), y.cold[2])), lit: r.lit, shade: css(mix3(hex(r.shade), hex(y.cold[0]), y.cold[2] * 0.6)) })) : y.hill ? p.ridge.map((r, q) => ({ crest: to(r.crest, y.hill, 0.4 + q * 0.4), mist: to(r.mist, y.hill, 0.3), lit: to(r.lit, y.hill, 0.7 + q * 0.5), shade: to(r.shade, y.hill, 0.3 + q * 0.3) })) : p.ridge }
}

// ---------- Himmel
/** Haufenwolken: große Ballen, daraus immer kleinere. Gerechnet wird ihre Höhe, das Licht fällt von links oben darauf. */
const CLOUDS = [
  { base: 249, lumps: [[250, 232, 13], [274, 222, 18], [300, 208, 24], [326, 190, 29], [356, 176, 32], [386, 194, 25], [410, 188, 21], [430, 204, 26], [446, 210, 24], [350, 164, 19], [333, 177, 17], [370, 172, 15], [320, 222, 24], [360, 214, 30], [400, 224, 26], [436, 228, 24]] },
  { base: 243, lumps: [[-6, 214, 20], [16, 206, 18], [36, 212, 16], [56, 222, 13], [74, 229, 9], [10, 226, 18], [44, 230, 14]] },
]
function puffs() {
  const r = dice(4711), out = []
  for (const { base, lumps } of CLOUDS) for (const [cx, cy, R] of lumps) {
    out.push([cx, cy, R, 0, base])
    for (let k = 0; k < 13; k++) { const w = -Math.PI * (0.02 + 0.96 * r()), d = R * (0.62 + 0.3 * r()), s = R * (0.26 + 0.26 * r()); out.push([cx + Math.cos(w) * d, cy + Math.sin(w) * d * 0.92, s, R * (0.1 + 0.45 * r()), base]) }
  }
  return out
}
function cumulus(sheet) {
  const { pw, ph, s } = sheet, z = new Float32Array(pw * ph).fill(-9), list = puffs(), fade = new Float32Array(pw * ph)
  for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) {
    const x = i / s, y = j / s; if (y < 110) continue
    const wx = x + fbm(x / 34, y / 30 + 4, 3) * 6 + fbm(x / 6, y / 6, 3) * 1.8, wy = y + fbm(x / 34 + 9, y / 30, 3) * 5 + fbm(x / 6 + 5, y / 6, 3) * 1.8
    let sum = 0, best = -9, base = 0
    for (const [cx, cy, r, up, b] of list) { const d2 = ((wx - cx) ** 2 + (wy - cy) ** 2) / (r * r); if (d2 < 1.3) { const v = d2 < 1 ? r * Math.sqrt(1 - d2) + up : (1 - d2) * r; const k = Math.exp(v * 0.55); sum += k; if (v > best) { best = v; base = b } } }
    if (best <= -9) continue
    let v = Math.log(sum) / 0.55, a = 1, f = 1 / 11
    if (v > 0) for (let o = 0; o < 2; o++) { v += (Math.abs(n2(wx * f + o * 7, wy * f + o * 3)) - 0.3) * a * 3 * cl(v / 7); a *= 0.45; f *= 1.9 }
    z[j * pw + i] = v; fade[j * pw + i] = 1 - ss(base - 44, base - 9, y + fbm(x / 26, y / 7, 3) * 7)
  }
  const soft = blur(z, pw, ph, 1, 2.6 * s)
  const at = (i, j) => soft[Math.max(0, Math.min(ph - 1, j)) * pw + Math.max(0, Math.min(pw - 1, i))]
  return (i, j) => {
    const own = z[j * pw + i]; if (own < -0.4) return null
    const v = at(i, j)
    const e = Math.max(1, Math.round(s * 1.5)), gx = (at(i + e, j) - at(i - e, j)) / (2 * e / s), gy = (at(i, j + e) - at(i, j - e)) / (2 * e / s), n = Math.hypot(gx, gy, 1.5)
    let light = Math.max(0, (gx * 0.58 + gy * 0.62 + 0.62) / n) + (own - v) * 0.045, dark = 0
    for (let k = 1; k < 13; k++) { const t = k * 1.7; dark = Math.max(dark, at(i - Math.round(0.66 * t * s), j - Math.round(0.75 * t * s)) - v - t * 0.62) }
    light = light * (1 - 0.6 * ss(0, 9, dark))
    return [ss(-0.3, 2.4, own) * fade[j * pw + i], light]
  }
}
/** Weichzeichner */
function blur(d, w, h, ch, sigma) {
  const n = Math.ceil(sigma * 2.6), k = Array.from({ length: 2 * n + 1 }, (_, i) => Math.exp(-((i - n) ** 2) / (2 * sigma * sigma))), sum = k.reduce((a, b) => a + b), t = new Float32Array(d.length), out = new Float32Array(d.length)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let c = 0; c < ch; c++) { let v = 0; for (let m = -n; m <= n; m++) v += k[m + n] * d[(j * w + Math.max(0, Math.min(w - 1, i + m))) * ch + c]; t[(j * w + i) * ch + c] = v / sum }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let c = 0; c < ch; c++) { let v = 0; for (let m = -n; m <= n; m++) v += k[m + n] * t[(Math.max(0, Math.min(h - 1, j + m)) * w + i) * ch + c]; out[(j * w + i) * ch + c] = v / sum }
  return out
}
async function himmel(time) {
  const p = LIGHT[time], sheet = new Sheet(W, SKY, 2), sky = ramp(p.sky), top = hex(p.sky[0][1])
  const cloud = time === 'day' ? cumulus(sheet) : null
  const cumul = ramp([[0, '#aebfc4'], [0.22, '#c6cdc9'], [0.45, '#e2ddd0'], [0.7, '#f7eedd'], [1, '#fffdf6']])
  const haze = hex(p.sky[4][1])
  sheet.paint((x, y, i, j) => {
    // Oben bleibt es bis zur ersten Zeile derselbe Ton: Er steht auch in der Statusleiste.
    const calm = ss(4, 40, y)
    let c = mix3(top, sky(y + n2(x / 120, y / 70) * 7 * calm), ss(2, 14, y))
    const dx = x - LX, dy = y - 238, d = Math.hypot(dx, dy * 1.25)
    if (time === 'dawn') {
      c = mix3(c, hex('#ffe3a6'), 0.8 * Math.exp(-d / 62) * calm); c = mix3(c, hex('#fff3cf'), 0.6 * Math.exp(-((d / 40) ** 2)))
      // Schäfchen und Bänke, von unten angestrahlt
      const w = fbm(x / 80 + 3, y / 40, 3) * 16, field = (a, b) => fbm((a + w) / 62 + 2.3, (b + w * 0.5) / 13 + 1.7, 5, 0.5) + 0.32 * fbm(a / 13 + 7, b / 5, 3)
      const v = field(x, y), env = ss(58, 104, y) * (1 - ss(190, 226, y)), a = ss(0.02, 0.52, v) * env
      if (a > 0.002) {
        const l = cl(0.42 + (v - field(x + Math.sign(dx) * -1.5, y + 3.2)) * 2.3 + 0.34 * Math.exp(-d / 120)), near = Math.exp(-d / 105)
        c = mix3(c, mix3(hex('#b196ab'), mix3(hex('#f3b79f'), hex('#fff0c6'), cl(near * 1.25)), l), a * 0.8)
      }
    } else if (time === 'night') {
      c = mix3(c, hex('#7f918f'), 0.34 * Math.exp(-Math.hypot(dx, (y - 150) * 0.8) / 95) * calm)
      const w = fbm(x / 85 + 3, y / 40, 3) * 20, field = (a, b) => fbm((a + w) / 88 + 7.7, (b + w * 0.4) / 17 + 5.4, 5, 0.5)
      const v = field(x, y), a = ss(0.03, 0.55, v) * ss(100, 158, y) * (1 - ss(214, 244, y))
      if (a > 0.002) c = mix3(c, mix3(hex('#26394a'), hex('#8c9d9c'), cl(0.3 + (v - field(x + 1.5, y - 3.2)) * 2 + 0.36 * Math.exp(-Math.abs(dx) / 90))), a * 0.5)
      // Milchstraße, nur ein Hauch
      const band = (x * 0.62 + y - 168) / 44; c = mix3(c, hex('#5a7078'), 0.2 * Math.exp(-band * band) * cl(0.6 + fbm(x / 22, y / 22, 4) * 1.2) * ss(20, 60, y) * (1 - ss(120, 190, y)))
    } else {
      c = mix3(c, hex('#fff3d6'), 0.4 * Math.exp(-Math.hypot(x - 40, (y - 170) * 1.3) / 130) * calm)
      // Hohe Schleier, kaum zu sehen
      const w = fbm(x / 90, y / 50 + 8, 3) * 24, v = fbm((x + w) / 120 + 5, (y + x * 0.12 + w * 0.4) / 24, 4, 0.45); c = mix3(c, hex('#fbf5e6'), 0.34 * ss(-0.05, 0.75, v) * ss(46, 86, y) * (1 - ss(150, 200, y)))
      const k = cloud(i, j); if (k) c = mix3(c, mix3(cumul(k[1]), haze, 0.55 * ss(196, 250, y)), k[0] * 0.98)
    }
    return [c, 1]
  })
  if (time === 'night') { // Sterne: viele feine, wenige hellere. Hinter Datum und Flamme (sie stehen je nach Gerät anders) bleiben sie schwach.
    const r = dice(77), star = hex('#fff6e2'), s = sheet.s
    for (let k = 0; k < 150; k++) {
      const x = r() * W, y = 5 + r() ** 1.15 * 175, words = (x < 238 || x > 338) && y > 8 && y < 112, big = r() ** 7 * (words ? 0.2 : 1), a = Math.min((0.16 + 0.5 * r() ** 1.6 + big * 0.4) * (1 - ss(95, 190, y)), words ? 0.3 : 1), rad = 0.34 + big * 0.62
      if (Math.hypot(x - LX, y - 120) < 60 && y > 60) continue
      if (words && y < 54) continue
      for (let j = Math.max(0, Math.floor((y - 3) * s)); j < (y + 3) * s; j++) for (let i = Math.max(0, Math.floor((x - 3) * s)); i < Math.min(sheet.pw, (x + 3) * s); i++) sheet.put(j * sheet.pw + i, star, a * Math.exp(-((Math.hypot((i + 0.5) / s - x, (j + 0.5) / s - y) / rad) ** 2)))
    }
  }
  return sheet
}

/** Sonne oder Mond mit Schein, für sich: So bleiben sie auf jedem Gerät rund und frei von Datum und Flamme. */
const DISC = 200
function licht(time) {
  const sheet = new Sheet(DISC, DISC, 3), night = time === 'night', rad = night ? 26 : 17, m = DISC / 2
  const glow = hex(night ? '#dfe3cf' : '#ffeebb')
  sheet.paint((x, y) => {
    const d = Math.hypot(x - m, y - m), out = Math.max(0, d - rad)
    const halo = (night ? 0.42 * Math.exp(-out / 7) + 0.2 * Math.exp(-out / 26) : 0.4 * Math.exp(-out / 6) + 0.36 * Math.exp(-out / 30)) * (1 - ss(m * 0.62, m * 0.99, d))
    const disc = 1 - ss(rad - 0.35, rad + 0.35, d)
    if (disc <= 0) return [glow, halo]
    let c
    if (night) { // Meere, ein paar Krater mit Strahlen, zum Rand hin etwas dunkler
      const u = ((x - m) * 0.8 - (y - m) * 0.6) / rad, v = ((x - m) * 0.6 + (y - m) * 0.8) / rad, sea = (a, b, r, k) => k * (1 - ss(r * 0.3, r * 1.12, Math.hypot(u - a + fbm(u * 2.2 + 3, v * 2.2 + a, 4) * 0.3, v - b + fbm(u * 2.2 + 5, v * 2.2 + b, 4) * 0.3)))
      const dark = 0.62 * cl(sea(-0.34, -0.36, 0.36, 0.8) + sea(0.2, -0.32, 0.27, 0.7) + sea(0.46, -0.08, 0.28, 0.66) + sea(-0.52, 0.08, 0.42, 0.62) + sea(-0.18, 0.34, 0.24, 0.5) + sea(0.66, 0.22, 0.16, 0.5) + sea(0.36, 0.16, 0.2, 0.42) + sea(-0.06, -0.24, 0.24, 0.6))
      const ray = 0.35 * Math.exp(-Math.hypot(u + 0.1, v - 0.68) / 0.13)
      c = mix3(hex('#fdf5de'), hex('#cfc6ab'), cl(dark * (0.85 + fbm(x / 7, y / 7, 4) * 0.5) - ray)); c = mix3(c, hex('#fffbec'), cl(ray)); c = mix3(c, hex('#d9cfae'), 0.42 * ss(0.62, 1, Math.hypot(u, v)))
    } else c = mix3(hex('#fffef6'), hex('#fff6d6'), ss(rad * 0.5, rad, d))
    return [mix3(glow, c, disc), Math.max(halo, disc)]
  })
  return sheet
}

// ---------- Bäume und Haus als Zeichnung
/** Eine Fichte mit hängenden Zweigen: dunkler Umriss, zur Sonne hin helle Zweige, im Winter Schnee */
function fichte(r, x, foot, h, w, t, side, detail = 1) {
  if (t.snow) return verschneit(r, x, foot, h, w, t, side)
  const n = Math.max(4, Math.min(16, Math.round(h * 0.5 * detail))), tier = [], bend = (r() - 0.5) * h * 0.05
  for (let k = 1; k <= n; k++) { const g = k / n; tier.push([foot - h * (1 - g * 0.95), w * (0.1 + 0.9 * g ** 0.82) * (0.78 + 0.4 * r()), w * (0.1 + 0.9 * g ** 0.82) * (0.78 + 0.4 * r())]) }
  const step = (h / n) * 0.95, X = (y) => x + bend * ((foot - y) / h)
  let right = '', left = ''
  for (const [y, a, b] of tier) { right += `L${f2(X(y) + a)} ${f2(y)}L${f2(X(y) + a * 0.5)} ${f2(y - step * 0.22)}`; left = `L${f2(X(y) - b * 0.5)} ${f2(y - step * 0.22)}L${f2(X(y) - b)} ${f2(y)}` + left }
  const out = [`<path d="M${f2(x + bend)} ${f2(foot - h)}${right}L${f2(x)} ${f2(foot)}${left}Z" fill="${t.dark}"/>`]
  const lw = Math.max(0.34, step * 0.36)
  tier.forEach(([y, a, b], k) => {
    const lit = side > 0 ? a : b, far = side > 0 ? b : a, y0 = y - step * 0.95, cx = X(y0), twig = (s, len, lift, tone, width, o) => out.push(`<path d="M${f2(cx + s * len * 0.06)} ${f2(y0 + lift)}Q${f2(cx + s * len * 0.6)} ${f2(y0 + step * 0.4 + lift)} ${f2(cx + s * len * 0.94)} ${f2(y - 0.1 + lift)}" stroke="${tone}" stroke-width="${f2(width)}" stroke-linecap="round" fill="none" opacity="${o}"/>`)
    twig(side, lit, 0, k < n * 0.7 ? t.light : t.mid, lw, 0.9); if (detail > 1 || h > 11) twig(side, lit * 0.62, step * 0.3, t.mid, lw, 0.8); twig(-side, far * 0.8, 0, t.mid, lw * 0.9, 0.45)
  })
  return out.join('')
}
/** Dieselbe Fichte im Winter: wenige breite Kappen aus Schnee, unter denen das Dunkel des Baums nur schmal hervorschaut */
function verschneit(r, x, foot, h, w, t, side) {
  const n = h > 10 ? 4 : 3, out = [`<path d="M${f2(x)} ${f2(foot - h)}L${f2(x + w * 0.96)} ${f2(foot - h * 0.09)}L${f2(x + w * 0.5)} ${f2(foot - 0.3)}H${f2(x - w * 0.5)}L${f2(x - w * 0.96)} ${f2(foot - h * 0.09)}Z" fill="${t.dark}"/>`]
  for (let k = n; k >= 1; k--) { // von unten nach oben, die obere Kappe liegt über der unteren
    const g = k / n, y1 = foot - h * (1 - g * 0.86) - h * 0.03, y0 = y1 - (h / n) * 1.12, half = (s) => w * (0.14 + 0.86 * g ** 0.85) * (0.82 + 0.34 * r()) * s
    const cap = (s, tone, o) => { const a = half(s), dip = (h / n) * (0.24 + 0.16 * r()); return `<path d="M${f2(x)} ${f2(Math.max(foot - h, y0))}Q${f2(x + a * 0.42)} ${f2(mix(y0, y1, 0.62))} ${f2(x + a)} ${f2(y1)}Q${f2(x + a * 0.6)} ${f2(y1 + dip * 0.4)} ${f2(x + a * 0.48)} ${f2(y1 - dip)}Q${f2(x + a * 0.2)} ${f2(y1 + dip * 0.3)} ${f2(x)} ${f2(y1 - dip * 0.7)}Z" fill="${tone}" opacity="${o}"/>` }
    out.push(cap(1, t.dark, 1).replace(/^<path /, '<path transform="translate(0 0.7)" '), cap(-1, t.dark, 1).replace(/^<path /, '<path transform="translate(0 0.7)" '), cap(-side, t.cold, 0.94), cap(side, t.snow, 0.96))
  }
  return out.join('')
}
/** Ein Laubbaum: Krone aus Ballen, dunkel unten, hell zur Sonne hin, am Rand einzelne Blätter */
function laubbaum(r, x, foot, h, w, t, side) {
  const out = [`<path d="M${f2(x - 0.3)} ${f2(foot)}L${f2(x - 0.1)} ${f2(foot - h * 0.5)}" stroke="${t.trunk}" stroke-width="${f2(Math.max(0.5, h * 0.055))}"/>`]
  const cy = foot - h * 0.6, ry = h * 0.42, blob = (px, py, s, tone, o = 1) => out.push(`<ellipse cx="${f2(px)}" cy="${f2(py)}" rx="${f2(s * 1.12)}" ry="${f2(s * 0.92)}" fill="${tone}" opacity="${o}"/>`)
  if (t.bare) { // kahl, mit Schnee auf den Ästen
    for (let k = 0; k < 13; k++) { const a = -Math.PI * (0.12 + 0.76 * (k + r() * 0.6) / 13), l = h * (0.42 + 0.18 * r()), y0 = foot - h * (0.28 + 0.2 * r()), ex = x + Math.cos(a) * l * 0.8, ey = y0 + Math.sin(a) * l, d = `M${f2(x)} ${f2(y0)}Q${f2(mix(x, ex, 0.4))} ${f2(mix(y0, ey, 0.7))} ${f2(ex)} ${f2(ey)}`; out.push(`<path d="${d}" stroke="${t.trunk}" stroke-width="0.42" fill="none" opacity="0.6"/>`, `<path d="${d}" transform="translate(0 -0.2)" stroke="${t.snow}" stroke-width="0.4" fill="none" opacity="0.7"/>`) }
    return out.join('')
  }
  const spots = Array.from({ length: 24 }, () => { const a = r() * 7, d = Math.sqrt(r()); return [Math.cos(a) * d * w * (0.84 - 0.16 * Math.sin(a)), Math.sin(a) * d * ry * 0.84, w * (0.2 + 0.14 * r())] }).sort((a, b) => a[1] - b[1])
  for (const [dx, dy, s] of spots) blob(x + dx - side * s * 0.14, cy + dy + s * 0.22, s, t.dark)
  for (const [dx, dy, s] of spots) blob(x + dx, cy + dy, s * 0.82, t.mid)
  for (const [dx, dy, s] of spots) if (dy < ry * 0.35) blob(x + dx + side * s * 0.24, cy + dy - s * 0.26, s * 0.55, t.light, 0.9)
  for (let k = 0; k < 40; k++) { const a = r() * 7, d = 0.35 + 0.78 * r(), px = Math.cos(a) * d * w * 0.95, py = Math.sin(a) * d * ry; blob(x + px, cy + py, 0.24 + 0.3 * r(), px * side - py > w * 0.1 && r() < 0.7 ? t.high : r() < 0.5 ? t.mid : t.light, 0.9) }
  return out.join('')
}
/** Der Wald auf einer Landzunge. Hinten stehen kleine, dunstige Bäume, am Ufer große und klare. */
function wald(p, land, x0, x1, seed) {
  const r = dice(seed), list = [], mist = hex(p.mist)
  for (let x = x0; x < x1; x += 2.7) { const top = land(x), deep = WATER - top; for (let y = top; y < WATER - 1; y += 3.1) { const k = deep < 3 ? 1 : cl((y - top) / 34); list.push([x + (r() - 0.5) * 3.4, Math.min(WATER - 0.6, y + (r() - 0.5) * 2.4), k, r(), deep]) } }
  list.sort((a, b) => a[1] - b[1])
  const out = []
  for (const [x, y, k, z, deep] of list) {
    const group = fbm(x / 20 + seed, y / 9, 2), sunny = cl(0.55 + fbm(x / 36 + seed * 3, y / 13, 2) * 1.6), thin = ss(2, 12, deep), shore = y > WATER - 7
    if (group < -0.3 && k > 0.2) continue // Lichtung
    if (thin < z * 0.9) continue
    const haze = mix(0.62, 0.05, k ** 0.7) + (1 - thin) * 0.3, of = (c, a = haze) => css(mix3(typeof c === 'string' ? hex(c) : c, mist, cl(a)))
    if (p.winter && !shore && fract(z * 7.3) < 0.42) continue // im Schnee steht er lichter, dazwischen bleibt es dunkel
    const h = mix(6.5, 15, k) * (p.winter ? 0.7 + 0.8 * z * z : 0.72 + 0.6 * z) * mix(0.72, 1, thin), high = z > 0.62 || k > 0.7
    const lucky = r(), leafy = p.year === 'herbst' ? 0.3 : p.year === 'fruehling' ? 0.24 : p.winter ? 0.12 : 0.2
    if (lucky < leafy * (shore ? 1.5 : 1) && k > 0.12) {
      const bloom = p.bloom && shore && lucky < 0.12, set = bloom ? p.bloom : p.gold && r() < 0.5 ? p.gold : p.bush, own = (z - 0.5) * 0.16
      const t = { trunk: of(p.wood[0]), dark: of(mix3(hex(set[0]), hex(p.wood[0]), 0.2 + own)), mid: of(mix3(hex(set[0]), hex(set[1]), 0.4 + 0.6 * sunny)), light: of(mix3(hex(set[1]), hex(set[2]), 0.3 + 0.7 * sunny)), high: of(mix3(hex(set[2]), hex(set[3]), sunny)), bare: p.winter, snow: of(p.snow[2]) }
      out.push(laubbaum(r, x, y + 0.4, h * 0.82, h * (0.36 + 0.1 * r()), t, p.side)); continue
    }
    const t = { dark: of(mix3(hex(p.wood[0]), hex(p.wood[1]), cl(0.3 + group * 0.5 + (z - 0.5) * 0.5))), mid: of(mix3(hex(p.wood[1]), hex(p.wood[2]), z * 0.35)), light: of(mix3(hex(p.wood[1]), high ? mix3(hex(p.wood[2]), hex(p.wood[3]), 0.7 * z) : hex(p.wood[2]), 0.25 + 0.75 * sunny)), snow: p.winter ? of(mix3(hex(p.snow[1]), hex(p.snow[2]), (p.night ? 0 : 0.06) + 0.36 * z), haze + (p.night ? 0.16 : 0.1)) : null, cold: p.winter ? of(mix3(hex(p.snow[0]), hex(p.snow[1]), 0.4 + 0.25 * z)) : null }
    if (p.winter) t.dark = of(mix3(mix3(hex(p.wood[0]), hex(p.wood[1]), 0.5), hex(p.snow[0]), 0.5), haze + 0.12)
    out.push(fichte(r, x, y + 0.5, h, h * (p.winter ? 0.17 : 0.2) + 0.5, t, p.side))
  }
  return out.join('')
}
/** Das kleine Haus am anderen Ufer mit Steg und Boot: Es sagt, wie weit weg das alles ist. */
const HOUSE = 92
function haus(p) {
  const { wall, side, roof, pane, line } = p.house, X = HOUSE, Y = WATER - 2, lit = p.night || p.dawn, snow = css(mix3(hex(p.snow[1]), hex(p.snow[2]), 0.75)), cold = css(mix3(hex(p.snow[0]), hex(p.snow[1]), 0.4))
  const win = (x) => `<rect x="${x}" y="${Y - 5.5}" width="2.3" height="2.9" fill="${pane}" stroke="${line}" stroke-width="0.35"/><path d="M${x + 1.15} ${Y - 5.5}v2.9M${x} ${Y - 4.1}h2.3" stroke="${line}" stroke-width="0.22"/>`
  return `<ellipse cx="${X + 8}" cy="${Y + 0.6}" rx="17" ry="1.9" fill="${p.winter ? snow : css(hex(p.ground[0]))}"/>
    <path d="M${X} ${Y - 7.2}L${X + 3.4} ${Y - 12.4}L${X + 6.8} ${Y - 7.2}V${Y + 0.4}H${X}Z" fill="${side}"/><rect x="${X + 6.8}" y="${Y - 7.2}" width="13.4" height="7.6" fill="${wall}"/>
    ${[1.6, 3.2, 4.8, 6.3].map((d) => `<path d="M${X + 0.2} ${Y - 7.2 + d}H${X + 20.2}" stroke="${line}" stroke-width="0.2" opacity="0.45"/>`).join('')}
    <rect x="${X + 13.4}" y="${Y - 15}" width="2" height="4.4" fill="${side}" stroke="${line}" stroke-width="0.25"/>${p.winter ? `<rect x="${X + 13.1}" y="${Y - 15.7}" width="2.6" height="0.9" rx="0.45" fill="${snow}"/>` : ''}
    <path d="M${X + 3.4} ${Y - 13.2}H${X + 17.4}L${X + 21.6} ${Y - 6.6}H${X + 7.6}Z" fill="${p.winter ? snow : roof}"/><path d="M${X + 3.4} ${Y - 13.2}L${X - 1} ${Y - 6.3}L${X} ${Y - 6.2}L${X + 3.4} ${Y - 11.5}L${X + 7.6} ${Y - 6.2}V${Y - 6.6}Z" fill="${p.winter ? cold : line}"/>
    <path d="M${X + 7.6} ${Y - 6.5}H${X + 21.6}" stroke="${p.winter ? cold : line}" stroke-width="0.5"/>
    <rect x="${X + 2.4}" y="${Y - 6}" width="1.9" height="2.4" fill="${lit ? pane : line}"/>${win(X + 8.6)}${win(X + 12.2)}<rect x="${X + 16.2}" y="${Y - 5.6}" width="2.3" height="5.9" fill="${lit ? pane : line}" stroke="${line}" stroke-width="0.35"/>
    <path d="M${X + 21} ${Y + 1.1}H${X + 44}" stroke="${p.winter ? snow : css(mix3(hex(roof), hex(wall), 0.5))}" stroke-width="0.95"/><path d="M${X + 21} ${Y + 1.7}H${X + 44}" stroke="${line}" stroke-width="0.45"/>`
}
function boot(p) {
  const { wall, side, line } = p.house, X = HOUSE, Y = WATER - 2, snow = css(hex(p.snow[2]))
  return `<path d="M${X + 27} ${Y + 1.2}v3M${X + 34} ${Y + 1.2}v3.3M${X + 41} ${Y + 1.2}v3.5M${X + 43.6} ${Y - 1.2}v6" stroke="${line}" stroke-width="0.5"/>
    <g stroke="${line}" fill="none" opacity="${p.night ? 0.5 : 0.3}"><path d="M${X + 27.1} ${Y + 4.4}l-0.3 1.1l0.4 1M${X + 33.9} ${Y + 4.7}l0.4 1.1l-0.4 1M${X + 41.1} ${Y + 4.9}l-0.4 1.2l0.3 0.9M${X + 43.7} ${Y + 5}l0.4 1.4l-0.6 1.5l0.4 1.5" stroke-width="0.5"/><path d="M${X + 21} ${Y + 6.6}h7.4M${X + 29.6} ${Y + 6.8}h5.6M${X + 36.4} ${Y + 6.7}h7.2M${X + 24} ${Y + 7.3}h6M${X + 34} ${Y + 7.5}h5.4" stroke-width="0.42"/>
    <path d="M${X + 48.2} ${Y + 4.3}h8.6M${X + 48.6} ${Y + 4.95}h9M${X + 47.6} ${Y + 5.6}h6.4M${X + 55.2} ${Y + 5.7}h2.8M${X + 49.6} ${Y + 6.3}h5" stroke-width="0.52" stroke-linecap="round"/></g>
    <path d="M${X + 47} ${Y + 2.1}q0.6 1.9 2 1.9h6.4q1.8 0 2.8-2.3q-2 0.7-5.4 0.7t-5.8-0.3Z" fill="${side}"/><path d="M${X + 47} ${Y + 2.1}q2.4 0.5 5.8 0.5t5.4-0.9" stroke="${p.winter ? snow : wall}" stroke-width="0.5" fill="none"/>`
}
/** Eine große Fichte aus der Nähe: Ast für Ast, mit Nadeln, die herabhängen */
function tanne(r, x, top, w, t, side) {
  const out = [], high = H + 14 - top, line = (d, tone, width, o = 1) => out.push(`<path d="${d}" stroke="${tone}" stroke-width="${f2(width)}" stroke-linecap="round" fill="none" opacity="${o}"/>`)
  const wide = (g) => w * (0.03 + 0.97 * g ** 0.86)
  out.push(`<path d="M${f2(x)} ${f2(top + 1)}L${f2(x + wide(1) * 0.55)} ${H + 14}H${f2(x - wide(1) * 0.55)}Z" fill="${t.dark}"/>`); line(`M${f2(x)} ${f2(top)}V${f2(top + 6)}`, t.mid, 0.6)
  for (let y = top + 1.4; y < H + 8; y += (1.5 + ((y - top) / high) * 1.5) * (t.snow ? 0.8 + 0.7 * r() : 1)) for (const s of r() < 0.5 ? [-1, 1, 0] : [1, -1, 0]) {
    const g = (y - top) / high, len = wide(g) * (s ? 0.66 + 0.42 * r() : 0.5) * (t.snow && s ? 0.8 + 0.42 * r() : 1), turn = s || (r() - 0.5) * 1.1, ex = x + turn * len, ey = y + len * (0.2 + 0.14 * r()) + (s ? 0 : len * 0.3), mx = x + turn * len * 0.55, my = y + len * 0.02
    const sunny = turn * side > 0, at = (k) => [(1 - k) ** 2 * x + 2 * k * (1 - k) * mx + k * k * ex, (1 - k) ** 2 * y + 2 * k * (1 - k) * my + k * k * ey]
    line(`M${f2(x)} ${f2(y)}Q${f2(mx)} ${f2(my)} ${f2(ex)} ${f2(ey)}`, t.dark, 0.9 + g * 0.7)
    const many = Math.ceil(4 + len * 0.95)
    for (let k = 0; k < many; k++) {
      const u = 0.12 + 0.88 * ((k + r() * 0.6) / many), [px, py] = at(Math.min(1, u)), l = (1.1 + len * 0.17) * (1.08 - u * 0.62) * (0.7 + 0.5 * r()), a = r(), tone = a < 0.34 ? t.mid : a < (sunny ? 0.72 : 0.9) ? t.light : t.high
      line(`M${f2(px)} ${f2(py - 0.2)}q${f2(turn * l * 0.42)} ${f2(l * 0.3)} ${f2(turn * l * 0.6)} ${f2(l)}`, tone, 0.42 + g * 0.24, sunny ? 0.95 : 0.7)
    }
    if (t.snow && s && r() < 0.64) { // Schnee liegt als Polster auf dem Ast, in der Mitte am dicksten
      const u0 = 0.06 + 0.3 * r(), u1 = 0.7 + 0.28 * r(), n = 6, up = [], low = []
      for (let k = 0; k <= n; k++) { const v = k / n, [px, py] = at(mix(u0, u1, v)), thick = (0.7 + 1.5 * g + len * 0.04) * Math.sin(Math.PI * (0.06 + 0.88 * v)) ** 0.7 * (0.8 + 0.4 * r()); up.push(`${f2(px)} ${f2(py - thick * 0.8)}`); low.unshift(`${f2(px)} ${f2(py + thick * 0.35 + (k % 2 ? 0.35 : -0.1) * (1 + g))}`) }
      out.push(`<path d="M${up.concat(low).join('L')}Z" fill="${sunny ? t.snow : t.cold}" stroke="${sunny ? t.snow : t.cold}" stroke-width="0.35" stroke-linejoin="round"/>`)
    }
  }
  return out.join('')
}
/** Wipfel unterhalb der Terrasse: Man schaut von oben auf den See. Im Frühling blüht dort ein Baum, im Herbst ist er kupfern. */
function wipfel(p) {
  const mist = hex(p.lake.near), out = []
  const one = (x, top, w, seed, a) => { const of = (c, m = a) => css(mix3(typeof c === 'string' ? hex(c) : c, mist, m)); out.push(tanne(dice(seed), x, top, w, { dark: of(mix3(hex(p.wood[0]), [0.2, 0, 0], 0.12)), mid: of(p.wood[0]), light: of(p.wood[1]), high: of(p.wood[2]), snow: p.winter ? of(mix3(hex(p.snow[1]), hex(p.snow[2]), 0.7), a * 0.6) : null, cold: p.winter ? of(mix3(hex(p.snow[0]), hex(p.snow[1]), 0.4), a * 0.6) : null }, p.side)) }
  one(62, 368, 17, 71, 0.34); one(33, 352, 22, 12, 0.16); one(6, 330, 30, 33, 0.02)
  one(404, 365, 18, 54, 0.3); one(434, 342, 27, 95, 0.05)
  return out.join('')
}

// ---------- Die Landschaft
async function land(time, year) {
  const p = toneOf(time, year), S = 2.75, sheet = new Sheet(W, H, S), { pw } = sheet, side = p.side
  const sun = dawnGlow(p)
  const chain = CREST.map((r) => relief(r, pw, sheet.ph, S, side))
  for (const [q, r] of CREST.entries()) {
    const t = p.ridge[q], crest = hex(t.crest), mist = hex(t.mist), lit = hex(t.lit), shade = hex(t.shade), snow = p.snow.map(hex)
    const { top, light, steep } = chain[q], cover = chain[q + 1]?.top
    sheet.paint((x, y, i, j) => {
      const d = y - top[i], g = j * pw + i; if (d < -0.6 || (cover && y > cover[i] + 1.2)) return null
      const a = ss(-0.35, 0.35, d), calm = 1 - 0.42 * Math.exp(-(((x - 219) / 88) ** 2)) // hinter dem Baum bleibt es ruhig
      // Dunst: Er steigt aus dem Tal und legt sich zuerst in die Mulden.
      const wisp = fbm(x / 74 + q * 9, y / 14 + q * 5, 4), fog = cl(ss(-2, [36, 30, 30][q], d + wisp * 9 * ss(4, 20, d) - 3) * 0.96 + 0.04 * cl(d / 8))
      const l = ss(0.34, 0.92, light[g] + fbm(x / 7, y / 6 + q, 3) * 0.06)
      let c = mix3(mix3(crest, shade, 0.55 * (1 - l) * calm), lit, 0.5 * l * ss(0, 7, d) * calm * [0.7, 0.85, 0.95][q])
      if (q > 0) { // Wald auf den Hängen: feine, stehende Tupfen, dichter im Schatten
        const wood = ss(-0.12, 0.3, fbm(x / 24 + q * 3, d / 14 + 6, 3) + (0.5 - l) * 0.24), dot = ss(-0.15, 0.4, n2(x / 0.95, y / 1.9 + q * 7) + 0.5 * n2(x / 2.1, y / 3.1))
        if (p.winter) c = mix3(c, mix3(snow[0], snow[2], 0.34 + 0.5 * l), [0, 0.7, 0.62][q])
        c = mix3(c, shade, wood * (0.22 + 0.34 * dot) * calm * [0, 0.62, 0.8][q])
      } else if (p.winter) {
        const rock = ss(0.1, 0.46, fbm(x / 8 + 3, d / 9, 4) * 0.8 + (steep[g] - 0.95) * 0.5 + (0.5 - l) * 0.35)
        c = mix3(c, mix3(snow[0], snow[2], (p.night ? 0.3 : 0.16) + (p.night ? 0.56 : 0.72) * l), 0.84 * (1 - rock * 0.42 * calm))
      }
      c = mix3(c, shade, 0.4 * (1 - ss(0, 1.1, d)) * (p.winter ? 0.35 : 1)) // der Kamm als feine Linie
      c = mix3(c, mist, fog)
      return [sun(c, x, y, [0.62, 0.44, 0.26][q] * Math.exp(-d / 34)), a]
    }, FROM, WATER + 1)
  }
  // Die Landzungen: Boden, Wald, Haus, am Wasser ein heller Saum
  const [g0, g1] = p.winter ? [hex(p.snow[1]), hex(p.snow[2])] : p.ground.map(hex), mist = hex(p.mist), pool = hex(p.pool), beach = p.winter ? hex(p.snow[2]) : hex(p.beach), under = mix3(mix3(hex(p.wood[0]), hex(p.wood[1]), 0.5), hex(p.snow[0]), 0.34)
  for (const [g, tip] of [[LAND_R, 1], [LAND_L, -1]]) sheet.paint((x, y) => {
    const d = y - g(x) - fbm(x / 9, tip, 3) * 1.4; if (d < -0.5 || y > WATER) return null
    let c = mix3(g0, g1, cl(0.5 + fbm(x / 16, y / 3.4, 4) * 0.9))
    if (p.winter) c = mix3(c, under, 0.86 * ss(1, 5, d) * (1 - ss(WATER - 5, WATER - 2.5, y))) // unter den Bäumen ist es dunkel
    c = mix3(c, mist, 0.55 - 0.45 * cl(d / 26))
    return [mix3(c, beach, 0.8 * ss(WATER - 1.5, WATER - 0.7, y + n2(x / 5, 2) * 0.5)), ss(-0.4, 0.4, d)]
  }, 280, WATER)
  const warm = (c, x, y) => sun(c, x, y, 0.34)
  await sheet.draw(wald(p, LAND_R, 246, 446, 501), warm)
  await sheet.draw(wald(p, LAND_L, -6, 196, 907) + haus(p), warm)
  // Dunst: Er liegt in der Mitte des Sees am dichtesten, dort steht der Baum davor.
  sheet.paint((x, y) => {
    const low = ss(WATER - 34, WATER - 2, y + fbm(x / 46 + 2, y / 9, 4) * 15), mid = 0.36 + 0.64 * Math.exp(-(((x - 219) / 62) ** 2)), a = low * mid * (p.night ? 0.5 : 0.66)
    const clear = 1 - 0.86 * Math.exp(-(((x - HOUSE - 12) / 26) ** 4)) // am Haus bleibt es klar
    return a > 0.003 ? [sun(pool, x, y, 0.5), a * clear] : null
  }, FROM + 40, WATER)
  if (p.night || p.dawn) lampe(sheet, p)
  wasser(sheet, p, sun)
  await sheet.draw(boot(p) + wipfel(p))
  return sheet
}
/** Morgens löst das Gegenlicht alles auf, was in der Nähe der Sonne liegt, nachts hellt der Mond es nur auf. */
function dawnGlow(p) {
  const tone = hex(p.dawn ? '#ffe9b8' : '#a9b8b2')
  return (c, x, y, a) => (p.dawn || p.night ? mix3(c, tone, a * (p.dawn ? 1 : 0.42) * Math.exp(-Math.abs(x - LX) / 74)) : c)
}
function lampe(sheet, p) {
  const tone = hex('#ffc873'), much = p.night ? 1 : 0.35
  sheet.paint((x, y) => { const d = Math.hypot(x - HOUSE - 12, (y - WATER + 5) * 1.35); return d < 34 && y < WATER ? [tone, much * 0.42 * Math.exp(-d / 7.5)] : null }, WATER - 34, WATER)
}
/** Der See: Er spiegelt das Ufer, zum Betrachter hin wird er tiefer. Über das ruhige Wasser ziehen hellere Bahnen. */
function wasser(sheet, p, sun) {
  const { pw, s } = sheet, c0 = sheet.c, a0 = sheet.a, sky = ramp(p.sky.map(([y, c]) => [y, c])), far = hex(p.lake.far), near = hex(p.lake.near), deep = hex(p.lake.deep), light = hex(p.lake.light), pool = hex(p.pool)
  const row = Math.floor(WATER * s)
  for (let j = row; j < sheet.ph; j++) for (let i = 0; i < pw; i++) {
    const x = (i + 0.5) / s, k = (j + 0.5) / s - WATER, v = 34 * Math.log(1 + k / 7) // Wellen: hinten dicht, vorn weit
    const wx = (n2(x / (9 + k * 0.5), v * 0.9) + 0.5 * n2(x / (4 + k * 0.2), v * 1.8)) * (0.35 + k * 0.05), wy = n2(x / (15 + k * 0.7) + 9, v * 1.1) * (0.3 + k * 0.13)
    let c = [0, 0, 0]
    for (let n = 0; n < 9; n++) {
      const u = (n + 0.5) / 9 - 0.5, sx = Math.max(0, Math.min(pw - 1, Math.round((x + wx + u * (n % 2 ? 1 : -1) * (0.5 + k * 0.045)) * s))), yy = WATER - 0.5 - k * 1.42 - Math.abs(wy) + u * (0.5 + k * 0.2), sy = Math.max(0, Math.min(row - 1, Math.round(yy * s))), q = sy * pw + sx, a = a0[q], b = a < 1 ? sky(yy) : null
      for (let m = 0; m < 3; m++) c[m] += (b ? mix(b[m], c0[q * 3 + m], a) : c0[q * 3 + m]) / 9
    }
    c = mix3(c, mix3(far, near, ss(0, 40, k)), 0.3 + 0.12 * ss(0, 30, k))
    c = mix3(c, deep, (p.night ? 0.5 : 0.34) * ss(16, 66, k))
    const lane = ss(0.1, 0.5, fbm(x / 105 + 4, v / 5.2 + 2, 4, 0.55)) * ss(1.5, 9, k), fine = ss(-0.25, 0.55, n2(x / (13 + k), v * 2.4) + 0.4 * n2(x / 5, v * 4))
    c = mix3(c, light, lane * (0.25 + 0.75 * fine) * (p.night ? 0.13 : 0.42))
    c = mix3(c, deep, 0.16 * ss(0.15, 0.6, fbm(x / 70 + 20, v / 4, 3)) * ss(4, 20, k))
    if (p.night || p.dawn) { // Lichtweg
      const w = (p.dawn ? 8 : 6) + k * 0.42, g = Math.exp(-(((x - LX) / w) ** 2)), spark = ss(-0.1, 0.45, n2(x / (5 + k * 0.12) + 3, v * 1.5) + 0.5 * n2(x / 3, v * 3))
      c = mix3(c, hex(p.dawn ? '#fff1c4' : '#e9e4c8'), cl(g * (0.25 + 0.75 * spark)) * (p.dawn ? 0.82 : 0.62))
    }
    if (p.night || p.dawn) for (const l of [3.3, 9.7, 13.3, 17.3]) c = mix3(c, hex('#ffd58a'), (p.night ? 0.62 : 0.26) * Math.exp(-(((x - HOUSE - l - n2(v * 0.8, l) * (0.3 + k * 0.05)) / (1 + k * 0.035)) ** 2) - k / 13) * ss(1, 5, k) * ss(-0.35, 0.35, n2(x / 7, v * 1.7)))
    c = mix3(c, sun(pool, x, WATER, 0.5), Math.exp(-k / 3.6) * (0.25 + 0.5 * Math.exp(-(((x - 219) / 74) ** 2))))
    c = mix3(c, deep, 0.4 * Math.exp(-((k / 0.7) ** 2)) * ss(26, 60, Math.abs(x - 219)))
    const q = j * pw + i; c0[q * 3] = c[0]; c0[q * 3 + 1] = c[1]; c0[q * 3 + 2] = c[2]; a0[q] = 1
  }
}

// ---------- Vorn die Brüstung aus hellem Stein. Auf ihrer Vorderseite steht die Schrift. Schnee, Laub und Blüten liegen
// als eigene Bilder darauf. BACK ist die hintere Kante, NOSE die vordere; auf VP laufen die Kanten des Bretts zu.
const SW = 480, SH = 150, BACK = 12, NOSE = 74, VP = [300, -330]
const ROCK = {
  day: { stone: ['#a5937c', '#dccfba', '#f3eadb'], face: ['#d3c4ad', '#eee3d2'], shine: '#fffaf0', moss: ['#7f8f5c', '#a7b077'] },
  dawn: { stone: ['#8f7a78', '#d5bba8', '#f6dfc6'], face: ['#cbb0a2', '#f0dccb'], shine: '#fff0cf', moss: ['#7c744e', '#a99a62'] },
  night: { stone: ['#1f2a2f', '#46545a', '#73827f'], face: ['#28343a', '#1a2428'], shine: '#b9c4b6', moss: ['#1f302a', '#34473a'] },
}
async function stein(time) {
  const k = ROCK[time], sheet = new Sheet(SW, SH, 2.5), stone = k.stone.map(hex), face = k.face.map(hex), shine = hex(k.shine), moss = k.moss.map(hex), day = time === 'day', night = time === 'night'
  const joint = (x, y) => Math.min(...[411, 33].map((at) => Math.abs(x - (y < NOSE ? at + ((VP[0] - at) * (NOSE - y)) / (NOSE - VP[1]) : at) - n2(y / 6, at) * 0.25)))
  sheet.paint((x, y) => {
    // Oben: geschliffener Kalkstein mit ruhigen Wolken, wenigen Poren und feinen Adern
    const depth = 1 + (y - BACK) / 60, u = x / depth + 90, cloudy = fbm(u / 40 + 3, y / 12 + 7, 5, 0.52), grain = fbm(x / 2.2, y / 1.1, 3, 0.6), pore = n2(x / 1.9 + 50, y / 0.85), vein = Math.abs(fbm(u / 58 + 11, y / 17 + 2, 4, 0.55))
    let c = mix3(stone[1], stone[2], cl(0.5 + cloudy * 0.62 + grain * 0.13 + (day ? (240 - x) : x - 240) / 900 + (night ? -0.16 : 0.04)))
    c = mix3(c, stone[0], 0.16 * (1 - ss(0, 0.022, vein)) + 0.4 * ss(0.6, 0.82, pore) * ss(-0.05, 0.35, cloudy))
    if (!day) { const w = 26 + (y - BACK) * 0.6; c = mix3(c, shine, (night ? 0.34 : 0.62) * Math.exp(-(((x - 374 - (y - BACK) * 0.1) / w) ** 2) - (y - BACK) / 52) * (0.8 + 0.4 * fbm(x / 13, y / 1.4, 3))) } // Schein von Sonne oder Mond
    else c = mix3(c, shine, 0.4 * Math.exp(-(((x - 70) / 120) ** 2)) * ss(-0.35, 0.5, fbm(x / 30 + 2, y / 9, 3)))
    c = mix3(c, shine, 0.75 * Math.exp(-(((y - BACK - 0.7) / 0.8) ** 2))) // hintere Kante im Licht
    const j = joint(x, y), gap = 1 - ss(0.3, 0.75, j)
    if (y > NOSE - 4) { // Vorderseite mit gerundeter Kante
      const g = cl((y - NOSE) / 62), rough = fbm(x / 46 + 30, y / 21, 4, 0.55)
      let f = mix3(face[0], face[1], 1 - (1 - g) ** 1.7); f = mix3(f, stone[0], (0.1 * cl(0.4 + rough) + 0.13 * ss(0.62, 0.84, pore)) * (1 - g))
      f = mix3(f, stone[0], (night ? 0.45 : 0.24) * Math.exp(-(((y - NOSE - 4.6) / 3.4) ** 2)))
      c = mix3(c, f, ss(NOSE - 2.4, NOSE + 2.6, y)); c = mix3(c, shine, (night ? 0.42 : 0.7) * Math.exp(-(((y - NOSE + 0.4) / 1.15) ** 2)) * (0.75 + 0.25 * rough) * (1 - gap * 0.8))
    }
    c = mix3(c, stone[0], gap * 0.8 * (1 - ss(NOSE - 1, NOSE + 3, y))) // Auf der Vorderseite steht Schrift, dort bleibt der Stein ganz.
    c = mix3(c, mix3(moss[0], moss[1], cl(0.5 + grain)), (1 - ss(0.3, 2.1, j + n2(x / 2, y / 1.6) * 1.1 - fbm(x / 7, y / 5, 2) * 1.8)) * 0.72 * (1 - ss(NOSE - 6, NOSE + 10, y)))
    return [c, ss(-0.25, 0.25, y - BACK)]
  }, BACK - 2)
  return sheet
}
/**
 * Schnee: eine dicke Decke mit scharfer Kante. Um das Brett ist der Stein frei, unregelmäßig wie freigefegt: links reicht
 * der Schnee bis kurz vor das Brett, dort steht bei alten Bäumen die kleine Beischale darauf, hinten rechts liegt eine
 * Verwehung. Der Schnee ist als Höhe gerechnet, daraus folgen Dicke, Licht, Schatten und der Überhang an der Vorderkante.
 */
const LEAN = 0.42 // so stark ist die Tiefe auf der Brüstung verkürzt
function schnee(time) {
  const p = LIGHT[time], S = 3, FINE = 2, k = S * FINE, w = SW * k, h = SH * k, night = time === 'night', day = time === 'day'
  const tone = ramp([[0, p.snow[0]], [0.55, p.snow[1]], [1, p.snow[2]]]), dark = hex(night ? '#0c1418' : day ? '#8b8074' : '#8a6f7c'), sun = day ? [-0.62, 0.66, 0.1] : [0.66, 0.62, -0.14]
  const left = curve([0, 120], [26, 117], [40, 113], [54, 109], [66, 107.5], [90, 104]), right = curve([0, 352], [26, 358], [36, 370], [48, 381], [60, 387.5], [74, 391], [90, 396]), back = curve([80, 27.5], [130, 28.5], [190, 27.2], [250, 28.4], [310, 27.6], [345, 30], [372, 34], [400, 35])
  const H = new Float32Array(w * h)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = (i + 0.5) / k, y = (j + 0.5) / k; if (y < BACK - 3 || y > NOSE + 12) continue
    // Abstand zur Mulde, zur hinteren und zur vorderen Kante, alles in Punkten der Breite
    const R = 13, a = Math.max(left(y) - x, x - right(y)) + R, b = (back(x) - y) / LEAN + R
    const free = Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - R + n2(x / 31, y / 13 + 3) * 5 + n2(x / 14 + 9, y / 7) * 1.5
    const rear = (y - BACK - 1.2 - n2(x / 44, 3.3) * 0.5) / LEAN, lip = (NOSE + 5.8 + n2(x / 37, 5.5) * 2.2 + n2(x / 15, 8.5) * 0.7 - y) / LEAN
    if (free <= 0 || rear <= 0 || lip <= 0) continue
    const edge = 15 - Math.hypot(Math.max(15 - free, 0), Math.max(15 - lip, 0)); if (edge <= 0) continue // runde Ecke, wo er vorn endet
    const round = (d, r) => Math.sqrt(1 - (1 - cl(d / r)) ** 2), thick = 7 + fbm(x / 52 + 5, y / 22, 2) * 2.6 + 1.6 * ss(4, 60, free) + 2.2 * Math.exp(-(((x - 384) / 20) ** 2) - ((y - 30) / 12) ** 2)
    H[j * w + i] = thick * round(Math.min(free, edge * 1.4), 9) * round(rear, 12) * (0.2 + 0.8 * round(lip, 19)) * ss(0, 1.6, Math.min(lip, edge))
  }
  const at = (i, j) => H[Math.max(0, Math.min(h - 1, j)) * w + Math.max(0, Math.min(w - 1, i))], big = new Sheet(SW, SH, k), soft = blur(H, w, h, 1, 0.7 * k)
  const smooth = (i, j) => soft[Math.max(0, Math.min(h - 1, j)) * w + Math.max(0, Math.min(w - 1, i))]
  for (let i = 0; i < w; i++) for (let j = Math.floor((BACK - 13) * k); j < (NOSE + 14) * k; j++) {
    if (j < 0) continue
    const q = j * w + i, x = (i + 0.5) / k, y = (j + 0.5) / k
    let g = Math.min(h - 1, j + Math.ceil(12.5 * k)); for (; g >= j; g--) { const z = at(i, g); if (z > 0.05 && g - z * k <= j) break }
    if (g >= j) {
      const e = Math.round(0.6 * k), gx = (smooth(i + e, g) - smooth(i - e, g)) / ((2 * e) / k), gz = (smooth(i, g + e) - smooth(i, g - e)) / ((2 * e) / k / LEAN), n = Math.hypot(gx, gz, 1)
      let v = (-gx * sun[0] + sun[1] - gz * sun[2]) / n / sun[1] // 1 = ebene Fläche
      let hide = 0; for (let m = 1; m < 12; m++) { const t = m * 1.5; hide = Math.max(hide, at(i + Math.round(sun[0] * t * k), g + Math.round(sun[2] * t * LEAN * k)) - H[g * w + i] - t * 0.5) }
      v = (night ? 0.7 : 0.84) + (v - 1) * (night ? 0.5 : 0.62) - 0.22 * ss(0, 2.4, hide) + fbm(x / 40, g / k / 13, 3) * 0.07
      const low = g / k - y; v -= 0.2 * (1 - ss(0, 3.4, low)) * ss(0.5, 1.6, Math.abs(gx) + Math.abs(gz)) // zum Stein hin im Schatten
      if (n < 1.1 && hash(Math.round(x * 2), Math.round((g / k) * 2)) > 0.997) v += 0.22 // Kristalle, nur auf der Fläche
      big.put(q, tone(time === 'dawn' ? 0.16 + 0.84 * cl(v) : cl(v)), 1)
    } else if (y > BACK) { // Schatten auf dem Stein: schmal an der Kante, dazu der Wurf vom Licht weg
      let near = 0, cast = 0
      for (let m = 1; m < 8; m++) { const t = m * 1.3; cast = Math.max(cast, ss(0, 2.2, at(i + Math.round(sun[0] * t * k), j + Math.round(sun[2] * t * LEAN * k)) - t * 0.62)); near = Math.max(near, ss(0.3, 3, Math.max(at(i - Math.round(t * k * 0.5), j), at(i + Math.round(t * k * 0.5), j), at(i, j - Math.round(t * k * 0.5)))) * (1 - t / 10)) }
      if (y > NOSE) cast = 0
      const a = Math.max(0.5 * near, (night ? 0.5 : 0.4) * cast) * (y > NOSE ? 0.8 : 1); if (a > 0.004) big.put(q, dark, a)
    }
  }
  return halve(big, FINE)
}
/** Rechnet feiner gezeichnete Blätter auf ihre Größe herunter: So sind Kanten glatt und trotzdem scharf. */
function halve(big, n) {
  const sheet = new Sheet(big.w, big.h, big.s / n)
  for (let j = 0; j < sheet.ph; j++) for (let i = 0; i < sheet.pw; i++) {
    let a = 0; const c = [0, 0, 0]
    for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) { const q = (j * n + v) * big.pw + i * n + u, b = big.a[q]; a += b; for (let m = 0; m < 3; m++) c[m] += big.c[q * 3 + m] * b }
    if (a > 0) sheet.put(j * sheet.pw + i, c.map((v) => v / a), a / (n * n))
  }
  return sheet
}
/** Ein paar Blätter oder Blütenblätter auf dem Stein, neben dem Brett */
async function streu(time, year) {
  const sheet = new Sheet(SW, SH, 2.5), spring = year === 'fruehling', of = { day: 0, dawn: 0.24, night: 0.62 }[time], to = hex({ day: '#ffffff', dawn: '#9a6a72', night: '#1b262c' }[time]), tone = (h) => css(mix3(hex(h), to, of)), out = []
  const lie = (x, y, turn, s, d, fill, vein) => out.push(`<g transform="translate(${x} ${y}) scale(1 0.5) rotate(${turn}) scale(${s})"><path d="${d}" transform="translate(0.9 1.3)" fill="${tone('#5a4433')}" opacity="0.26"/><path d="${d}" fill="${tone(fill)}"/>${vein ? `<path d="${vein}" stroke="${tone('#6e4530')}" stroke-width="0.55" fill="none" opacity="0.8"/>` : ''}</g>`)
  const ahorn = 'M0 6L-0.5 2.4L-3.6 4L-2.9 1.6L-6.4 0.8L-4.4 -0.8L-5.4 -3.8L-2.7 -2.7L-2 -4.6L0 -7.6L2 -4.6L2.7 -2.7L5.4 -3.8L4.4 -0.8L6.4 0.8L2.9 1.6L3.6 4L0.5 2.4Z', blatt = 'M-6.4 0Q-1.6 -4 6.4 0Q-1 3.8 -6.4 0Z', petal = 'M0 3Q-3 0.6 -2 -2.2Q-1 -3.2 0 -2.3Q1 -3.2 2 -2.2Q3 0.6 0 3Z'
  if (spring) for (const [x, y, a, s, f] of [[62, 37, 20, 0.9, 0], [71, 41, 130, 0.75, 1], [50, 58, -40, 1, 1], [84, 62, 80, 0.8, 0], [402, 33, -70, 0.8, 1], [417, 47, 10, 1, 0], [407, 61, 150, 0.85, 1], [430, 38, 60, 0.75, 0], [97, 70, 10, 0.8, 1]]) lie(x, y, a, s, petal, ['#f6dcd4', '#ecc3bd'][f])
  else for (const [x, y, a, s, d, f] of [[66, 38, 24, 0.86, ahorn, '#a9643f'], [52, 60, -30, 0.8, blatt, '#c39558'], [84, 58, 66, 0.72, blatt, '#8c5637'], [404, 33, -14, 0.7, blatt, '#b98a50'], [419, 56, 200, 0.95, ahorn, '#bb7a48'], [398, 65, -52, 0.7, blatt, '#a06a42']]) lie(x, y, a, s, d, f, d === ahorn ? 'M0 7V-5M0 1L-4 -2.4M0 1L4 -2.4' : 'M-7.6 0.3L5 0')
  await sheet.draw(out.join('')); return sheet
}

// ---------- Was sich bewegt: nur Deckkraft, die Farbe kommt aus dem CSS
const nur = (w, h, s, f) => { const sheet = new Sheet(w, h, s); sheet.paint((x, y) => [[1, 0, 0], cl(f(x, y))]); return sheet }
/** Wandernder Dunst */
const dunst = () => nur(320, 45, 2, (x, y) => ss(-0.25, 0.6, fbm(x / 60, y / 8.5 + 3, 4) + fbm(x / 22 + 8, y / 5.5, 3) * 0.3) * Math.sin(Math.PI * cl(y / 45)) ** 1.6 * ss(0, 40, x) * ss(320, 280, x))
/** Lichtreflexe auf dem Wasser, zwei verschiedene: Sie leuchten abwechselnd auf. */
const glanz = (seed) => nur(130, 60, 2.75, (x, y) => { const v = 34 * Math.log(1 + y / 7), w = 7 + y * 0.44, n = n2(x / (8 + y * 0.16) + seed, v * 1.2 + n2(x / 19, y / 9) * 0.7 + seed) + 0.4 * n2(x / 4 + seed, v * 2.6); return ss(0.4, 0.66, n) * Math.exp(-(((x - 65) / w) ** 2)) * ss(0, 3, y) })
/** Rauch über dem Kamin */
const rauch = () => nur(20, 34, 3, (x, y) => { const k = 1 - y / 34, m = 10 + Math.sin(k * 5) * 2.2 * k + k * 2.4, w = 0.7 + k * 3.4; return 0.85 * Math.exp(-(((x - m + fbm(x / 5, y / 7, 3) * 2.4 * k) / w) ** 2)) * (1 - k) ** 1.1 * ss(34, 31, y) })
/** Papierkorn */
async function korn(name) {
  const g = 192, k = Buffer.alloc(g * g * 4)
  for (let q = 0; q < g * g; q++) { const v = hash(q, 1) + hash(q, 2) - 1; k.set(v > 0 ? [255, 250, 240, v * 9] : [60, 35, 20, -v * 10], q * 4) }
  const info = await sharp(k, { raw: { width: g, height: g, channels: 4 } }).png({ compressionLevel: 9 }).toFile(`${OUT}${name}.png`); return `${name} ${(info.size / 1024).toFixed(1)} kB`
}

// ---------- Aufträge
const TIMES = ['dawn', 'day', 'night'], YEARS = ['fruehling', 'gruen', 'herbst', 'winter']
const JOBS = {}
for (const t of TIMES) JOBS[`himmel-${t}`] = async (n) => (await himmel(t)).save(n, { quality: 96, alpha: false })
JOBS['licht-dawn'] = async (n) => licht('dawn').save(n, { quality: 90 }); JOBS['licht-night'] = async (n) => licht('night').save(n, { quality: 90 })
for (const t of TIMES) for (const y of YEARS) JOBS[`land-${t}-${y}`] = async (n) => (await land(t, y)).save(n, { quality: 82, from: FROM })

for (const t of TIMES) {
  JOBS[`stein-${t}`] = async (n) => (await stein(t)).save(n, { quality: 86, from: BACK - 2 })
  JOBS[`schnee-${t}`] = async (n) => schnee(t).save(n, { quality: 82 })
  JOBS[`laub-${t}`] = async (n) => (await streu(t, 'herbst')).save(n, { quality: 84 })
  JOBS[`blueten-${t}`] = async (n) => (await streu(t, 'fruehling')).save(n, { quality: 84 })
}
JOBS.dunst = async (n) => dunst().save(n, { quality: 1, alphaQuality: 80 }); JOBS.rauch = async (n) => rauch().save(n, { quality: 1, alphaQuality: 80 })
JOBS['glanz-1'] = async (n) => glanz(3).save(n, { quality: 1, alphaQuality: 70 }); JOBS['glanz-2'] = async (n) => glanz(41).save(n, { quality: 1, alphaQuality: 70 }); JOBS.korn = korn

if (isMainThread) {
  mkdirSync(OUT, { recursive: true })
  const want = process.argv.slice(2), names = Object.keys(JOBS).filter((n) => want.length === 0 || want.some((w) => n.startsWith(w))), many = Math.min(names.length, Math.max(1, availableParallelism() - 4), 12)
  for (let k = 0; k < many; k++) { const w = new Worker(new URL(import.meta.url), { workerData: 1 }), next = () => (names.length ? w.postMessage(names.shift()) : w.terminate()); w.on('message', (m) => { console.log(m); next() }); w.on('error', (e) => { console.error(e); process.exitCode = 1 }); next() }
} else parentPort.on('message', async (n) => { const from = Date.now(); parentPort.postMessage(`${await JOBS[n](n)}, ${((Date.now() - from) / 1000).toFixed(1)} s`) })
