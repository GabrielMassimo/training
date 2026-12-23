// Rechnet aus den zwei Studiofotos der Startseite alles, was das lebendige Bild braucht:
//   src/images/<foto>-morgen.webp   dasselbe Studio im ersten Licht
//   src/images/<foto>-nacht.webp    dasselbe Studio am Abend, beleuchtet von der Lichtleiste
//   src/images/<foto>-maske.webp    wo sich etwas bewegen darf (gelesen von src/studio.ts)
// Aufruf: node scripts/make-studio.mjs            rechnet alles neu (knapp zwei Minuten)
//         node scripts/make-studio.mjs --nach=<Ordner>   legt alles zum Ausprobieren in einen anderen Ordner
//
// So geht es: Beide Fotos zeigen denselben Raum mit derselben Kamera. Umrisse von Scheiben, Geräten und
// Olivenbaum stehen unten als Zahlen. Aus dem Holz und dem Boden wird das Sonnenlicht herausgerechnet: Die
// Maserung läuft senkrecht, die Sonnenflecken schräg, deshalb lassen sich beide trennen. Geräte und Raum
// werden dabei in zwei Schichten zerlegt. Jede bekommt für sich neues Licht, erst dann kommen sie wieder
// zusammen. So bleibt an den Kanten nichts von der alten Sonne stehen. Die zwei Originale bleiben, wie sie sind.

import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const FROM = fileURLToPath(new URL('../src/images/', import.meta.url))
const option = process.argv.find((a) => a.startsWith('--nach='))?.slice(7)
const TO = option ? `${option.replace(/[\\/]$/, '')}/` : FROM
mkdirSync(TO, { recursive: true })

/** Kantenlänge der Fotos */
const N = 1254
const SIZE = N * N

// ---------------------------------------------------------------- Rechnen mit Bildern

const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v)
/** Weicher Übergang von 0 nach 1 zwischen zwei Werten */
const ramp = (from, to, v) => {
  const t = clamp((v - from) / (to - from))
  return t * t * (3 - 2 * t)
}
const toLight = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const toScreen = (v) => (v <= 0.0031308 ? 12.92 * Math.max(0, v) : 1.055 * v ** (1 / 2.4) - 0.055)
const times = (a, b) => a.map((v, i) => v * b[i])
const brightness = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b
const brightnessOf = ([r, g, b]) => r.map((v, i) => brightness(v, g[i], b[i]))

/** Mittelwert in einem Kasten, waagerecht und senkrecht */
function box(src, r, across = true, down = true) {
  const size = 2 * r + 1
  let a = src
  if (across) {
    const o = new Float32Array(SIZE)
    for (let y = 0; y < N; y++) {
      const row = y * N
      let sum = 0
      for (let k = -r; k <= r; k++) sum += a[row + clamp(k, 0, N - 1)]
      for (let x = 0; x < N; x++) {
        o[row + x] = sum / size
        sum += a[row + Math.min(N - 1, x + r + 1)] - a[row + Math.max(0, x - r)]
      }
    }
    a = o
  }
  if (down) {
    const o = new Float32Array(SIZE)
    for (let x = 0; x < N; x++) {
      let sum = 0
      for (let k = -r; k <= r; k++) sum += a[clamp(k, 0, N - 1) * N + x]
      for (let y = 0; y < N; y++) {
        o[y * N + x] = sum / size
        sum += a[Math.min(N - 1, y + r + 1) * N + x] - a[Math.max(0, y - r) * N + x]
      }
    }
    a = o
  }
  return a
}

/** Weichzeichner, dreimal der Kasten */
function soft(src, sigma, across = true, down = true) {
  const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2))
  return box(box(box(src, r, across, down), r, across, down), r, across, down)
}

/** Weichzeichner, der nur Stellen innerhalb der Maske mischt */
function softInside(src, mask, sigma, across = true, down = true) {
  const sum = soft(times(src, mask), sigma, across, down)
  const weight = soft(mask, sigma, across, down)
  return src.map((v, i) => (weight[i] > 0.004 ? sum[i] / weight[i] : v))
}

/** Verwischt innerhalb der Maske entlang einer Richtung. So verschwindet die Maserung, die Kanten der Flecken bleiben. */
function smear(src, mask, dx, dy, sigma) {
  const o = new Float32Array(SIZE)
  const reach = Math.ceil(sigma * 2.4)
  const length = Math.hypot(dx, dy)
  const weights = []
  for (let k = -reach; k <= reach; k++) weights.push(Math.exp((-k * k) / (2 * sigma * sigma)))
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x
      if (mask[i] < 0.02) continue
      let sum = 0
      let weight = 0
      for (let k = -reach; k <= reach; k++) {
        const px = Math.round(x + (k * dx) / length)
        const py = Math.round(y + (k * dy) / length)
        if (px < 0 || py < 0 || px >= N || py >= N) continue
        const j = py * N + px
        const w = weights[k + reach] * mask[j] * mask[j]
        sum += w * src[j]
        weight += w
      }
      o[i] = weight > 1e-4 ? sum / weight : src[i]
    }
  }
  return o
}

/** Der kleinste Wert in der Nachbarschaft */
function lowest(src, r) {
  let a = src
  for (const step of [1, N]) {
    const o = new Float32Array(SIZE)
    for (let i = 0; i < SIZE; i++) {
      let v = Infinity
      for (let k = -r; k <= r; k++) v = Math.min(v, a[i + k * step] ?? Infinity)
      o[i] = v
    }
    a = o
  }
  return a
}

/** Schmiegt eine Maske an die Kanten des Fotos an. */
function hug(guide, mask, r, eps) {
  const mg = box(guide, r)
  const mm = box(mask, r)
  const gm = box(times(guide, mask), r)
  const gg = box(times(guide, guide), r)
  const a = mg.map((_, i) => (gm[i] - mg[i] * mm[i]) / (gg[i] - mg[i] * mg[i] + eps))
  const b = a.map((v, i) => mm[i] - v * mg[i])
  const ma = box(a, r)
  const mb = box(b, r)
  return guide.map((v, i) => ma[i] * v + mb[i])
}

/**
 * Stellt frei, was vor der Wand steht. `rough` ist der von Hand gezeichnete Umriss, er stimmt auf zwei, drei
 * Punkte. Sicher sind damit das Innere und alles weiter draußen, der Saum dazwischen ist offen. Dort gilt:
 * In jedem kleinen Fenster des Fotos hängt die Deckkraft linear von der Farbe ab (Levin u. a., 2008). Das
 * gibt ein großes Gleichungssystem, gelöst mit konjugierten Gradienten, nur im Ausschnitt [x0, y0, x1, y1].
 * `sure` sind Stellen, die auf jeden Fall dazugehören: dünne Bügel, die im Umriss kein Inneres haben.
 */
function cutOut(photo, rough, sure, [x0, y0, x1, y1]) {
  const w = x1 - x0
  const h = y1 - y0
  const size = w * h
  const crop = (a) => Float64Array.from({ length: size }, (_, i) => a[(y0 + Math.floor(i / w)) * N + x0 + (i % w)])
  /** Summe über 3 × 3 Punkte, am Rand entsprechend weniger */
  const sum = (a) => {
    const row = new Float64Array(size)
    const o = new Float64Array(size)
    for (let i = 0; i < size; i++) {
      const x = i % w
      row[i] = a[i] + (x > 0 ? a[i - 1] : 0) + (x < w - 1 ? a[i + 1] : 0)
    }
    for (let i = 0; i < size; i++) o[i] = row[i] + (i >= w ? row[i - w] : 0) + (i < size - w ? row[i + w] : 0)
    return o
  }
  const n = sum(new Float64Array(size).fill(1))
  const mean = (a) => sum(a).map((v, i) => v / n[i])
  const image = photo.rgb.map(crop)
  const middle = image.map(mean)
  // Kehrwert der Farbstreuung je Fenster: sechs Zahlen, weil die Matrix symmetrisch ist
  const spread = [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [2, 2]].map(([p, q]) => {
    const m = mean(image[p].map((v, i) => v * image[q][i]))
    return m.map((v, i) => v - middle[p][i] * middle[q][i] + (p === q ? 2e-5 : 0))
  })
  const inverse = spread.map(() => new Float64Array(size))
  for (let i = 0; i < size; i++) {
    const [a, b, c, d, e, f] = spread.map((m) => m[i])
    const parts = [d * f - e * e, c * e - b * f, b * e - c * d, a * f - c * c, b * c - a * e, a * d - b * b]
    const whole = a * parts[0] + b * parts[1] + c * parts[2]
    parts.forEach((v, k) => (inverse[k][i] = v / whole))
  }
  const core = crop(sure)
  const outline = crop(rough).map((v, i) => Math.max(v, core[i]))
  const tight = crop(box(rough, 3))
  const loose = crop(box(rough, 4))
  const trust = outline.map((_, i) => (tight[i] > 0.999 || loose[i] < 0.001 || core[i] > 0.6 ? 10 : 0.002))
  const apply = (p) => {
    const m = mean(p)
    const c = image.map((band, k) => mean(band.map((v, i) => v * p[i])).map((v, i) => v - middle[k][i] * m[i]))
    const [a, b, d] = [0, 1, 2].map((k) => {
      const [u, v, z] = [[0, 1, 2], [1, 3, 4], [2, 4, 5]][k].map((j) => inverse[j])
      return c[0].map((q, i) => u[i] * q + v[i] * c[1][i] + z[i] * c[2][i])
    })
    const offset = sum(m.map((v, i) => v - a[i] * middle[0][i] - b[i] * middle[1][i] - d[i] * middle[2][i]))
    const [sa, sb, sd] = [a, b, d].map(sum)
    return p.map((v, i) => (n[i] + trust[i]) * v - sa[i] * image[0][i] - sb[i] * image[1][i] - sd[i] * image[2][i] - offset[i])
  }
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0)
  const x = outline.slice()
  const start = apply(x)
  const rest = outline.map((v, i) => trust[i] * v - start[i])
  let step = rest.slice()
  let error = dot(rest, rest)
  for (let round = 0; round < 160 && error > 1e-3; round++) {
    const q = apply(step)
    const far = error / dot(step, q)
    for (let i = 0; i < size; i++) {
      x[i] += far * step[i]
      rest[i] -= far * q[i]
    }
    const next = dot(rest, rest)
    step = step.map((v, i) => rest[i] + (next / error) * v)
    error = next
  }
  const o = rough.slice()
  for (let i = 0; i < size; i++) o[(y0 + Math.floor(i / w)) * N + x0 + (i % w)] = ramp(0.04, 0.96, x[i])
  return o
}

/**
 * Setzt Werte dort fort, wo nichts bekannt ist: aus der Nachbarschaft, erst aus der nächsten, dann weiter weg.
 * `steps` sind Weiten und Richtungen für den Weichzeichner.
 */
function spreadOut(values, known, steps) {
  const o = values.slice()
  const done = known.slice()
  for (const [sigma, across, down] of steps) {
    const sums = soft(times(values, known), sigma, across, down)
    const weights = soft(known, sigma, across, down)
    for (let i = 0; i < SIZE; i++) {
      if (done[i] > 0 || weights[i] < 0.02) continue
      o[i] = sums[i] / weights[i]
      done[i] = 1
    }
  }
  return o
}

/**
 * Legt eine glatte Fläche an die untere Grenze der Werte: So hell wäre es ohne Sonne.
 * Stellen weit darüber (Sonnenflecken) zählen mit jeder Runde weniger.
 */
function floorOf(values, mask, degree) {
  const terms = (x, y) => {
    const u = (x / N) * 2 - 1
    const v = (y / N) * 2 - 1
    return degree === 2 ? [1, u, v, u * u, u * v, v * v] : [1, u, v]
  }
  const n = terms(0, 0).length
  const points = []
  for (let y = 0; y < N; y += 5)
    for (let x = 0; x < N; x += 5) if (mask[y * N + x] > 0.97) points.push([terms(x, y), values[y * N + x]])
  let weights = points.map(() => 1)
  let c = []
  for (let round = 0; round < 14; round++) {
    const m = Array.from({ length: n }, () => new Array(n + 1).fill(0))
    points.forEach(([t, s], k) => {
      for (let a = 0; a < n; a++) {
        for (let b = 0; b < n; b++) m[a][b] += weights[k] * t[a] * t[b]
        m[a][n] += weights[k] * t[a] * s
      }
    })
    for (let a = 0; a < n; a++) m[a][a] += 1e-6 * points.length
    for (let a = 0; a < n; a++) {
      let p = a
      for (let b = a + 1; b < n; b++) if (Math.abs(m[b][a]) > Math.abs(m[p][a])) p = b
      ;[m[a], m[p]] = [m[p], m[a]]
      for (let b = 0; b < n; b++) {
        if (b === a) continue
        const f = m[b][a] / m[a][a]
        for (let q = a; q <= n; q++) m[b][q] -= f * m[a][q]
      }
    }
    c = m.map((row, a) => row[n] / row[a])
    weights = points.map(([t, s]) => {
      const over = s - t.reduce((sum, v, a) => sum + v * c[a], 0)
      return over > 0.03 ? 0.0048 / (over + 0.05) : 1
    })
  }
  const o = new Float32Array(SIZE)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++)
      if (mask[y * N + x] > 0.02) o[y * N + x] = terms(x, y).reduce((sum, v, a) => sum + v * c[a], 0)
  return o
}

/** Der Wert, unter dem dieser Anteil der Stellen in der Maske liegt */
function quantile(values, mask, share) {
  const some = []
  for (let i = 0; i < SIZE; i += 7) if (mask[i] > 0.97) some.push(values[i])
  some.sort((a, b) => a - b)
  return some[Math.floor(some.length * share)] ?? 0
}

/** Zufall mit festem Anfang: Jeder Lauf gibt dieselben Bilder. */
function dice(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------------------------------------------------------------- Umrisse im Foto, in Bildpunkten

const area = (points) => `<path d="M${points.trim()}Z"/>`
const areas = (lines) => lines.trim().split('\n').map(area).join('')
const ellipse = (cx, cy, rx, ry) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`
const stroke = (points, width, color = '#fff') =>
  `<path d="M${points}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
const face = (points, color) => `<path d="M${points}Z" fill="${color}"/>`
const lists = (text) => text.trim().split(/[|\n]/).map((s) => s.trim().split(/\s+/).map(Number))

async function maskOf(shapes, holes = '') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}"><rect width="100%" height="100%"/><g fill="#fff">${shapes}</g>${holes}</svg>`
  const raw = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer()
  const o = new Float32Array(SIZE)
  for (let i = 0; i < SIZE; i++) o[i] = raw[i * 3] / 255
  return o
}

/** Die Scheiben: hier sieht man nach draußen. */
const PANES = areas(`
24 0 46.5 0 46.5 786 24 786
113.5 0 158 0 158 895 113.5 910
192 0 210 0 210 873 184 885 184 500
232.5 0 260 0 260 858 232.5 868
345.5 0 399 0 399 812 345.5 832
419.5 0 423.5 0 423.5 803 419.5 805
444 0 467 0 467 790 444 797
477 0 490 0 490 783 477 787`)
/** Die Querstreben davor */
const bar = (x0, y0, x1, y1, width) => `<path d="M${x0} ${y0}L${x1} ${y1}" stroke="#000" stroke-width="${width}" fill="none"/>`
const BARS = [
  bar(108, 8, 292, 180, 15), bar(230, 466, 292, 493, 9), bar(108, 692, 292, 690, 14),
  bar(340, 112, 440, 212, 12), bar(340, -32, 440, 68, 13), bar(340, 300, 440, 374, 9), bar(340, 508, 440, 547, 9),
  bar(340, 689, 440, 687, 9), bar(440, 91, 500, 195, 9), bar(440, 212, 500, 288, 10), bar(440, 376, 500, 428, 8),
  bar(440, 545, 500, 572, 8), bar(440, 688, 500, 685, 8), '<path d="M440 0L440 18L500 122L500 0Z" fill="#000"/>',
].join('')

/** Grober Umriss des Olivenbaums */
const TREE = area(
  '0 130 58 130 62 150 78 138 145 132 150 180 192 185 222 198 255 200 290 200 300 170 308 150 328 130 352 124 385 124 405 160 418 215 418 262 398 285 385 285 392 320 425 340 422 378 395 402 380 418 335 420 325 435 300 428 275 445 262 470 262 500 240 500 225 495 200 500 172 495 150 485 122 485 112 497 95 500 70 560 50 600 40 625 0 625',
)
/** Vor den Scheiben von Hand nachgezeichnet: Blätter (Anfang, Ende, Breite) und Zweige (Punkte, Breite) */
const LEAVES = lists(`126 335 110 375 8|140 365 114 379 7|162 370 148 425 9|112 260 131 234 8|118 220 141 247 7|135 225 150 250 6|153 233 158 213 4|125 270 157 301 8|115 270 119 300 7|115 300 127 332 7|110 383 141 390 7|133 393 134 428 8|113 417 125 433 6|119 163 114 184 7|135 157 125 168 4|143 181 115 206 8|126 168 113 196 5
220 213 189 233 7|204 195 198 211 4|203 311 198 328 7|217 317 203 325 5|204 364 226 359 7|226 377 185 406 9|211 409 231 415 7|195 416 192 436 6|190 436 183 451 5|188 464 199 488 7|183 458 197 482 5|184 300 206 297 5
233 203 240 236 7|251 216 243 241 6|268 212 249 238 9|242 268 233 309 8|259 284 234 308 9|217 339 256 350 10|253 361 259 386 7|259 451 234 467 8|235 471 239 487 7|241 404 263 433 7|248 416 255 406 3|254 243 263 263 6
362 134 363 159 6|348 164 344 180 8|369 175 355 209 7|364 184 344 201 5|385 199 356 208 8|393 186 364 199 7|376 228 411 222 9|349 309 347 327 8|358 304 355 321 4|374 344 361 361 4|352 346 345 366 5|378 366 389 387 8|386 365 394 380 7|342 381 361 411 7|365 391 375 403 4|349 255 358 269 3
22 230 38 269 6|34 229 38 263 8|48 236 45 261 7|28 288 33 306 8|29 356 37 376 6|40 428 36 452 9|14 270 25 296 8|8 256 30 275 7|22 325 38 350 6|24 200 40 225 5|18 440 18 466 5`)
const TWIGS = lists(`108 457 125 438 140 430 160 418 9|108 278 118 267 130 261 160 249 4|125 222 145 231 158 269 5|125 357 140 345 152 338 162 318 5|135 440 150 445 165 452 5|126 477 165 464 3
180 240 195 232 212 240 4|193 308 194 335 199 350 199 368 190 385 180 405 6|215 335 202 358 5|180 411 213 410 235 402 255 396 265 388 5|198 372 202 394 3|188 366 197 374 4|180 453 200 443 213 436 215 430 211 419 5|183 452 205 461 220 465 240 461 5|183 455 212 457 225 449 239 441 5
239 235 236 255 233 275 230 296 5|243 243 255 235 272 232 4|227 313 245 305 265 297 5|229 319 240 318 225 333 213 340 6|235 312 258 312 266 318 4|262 345 259 383 249 398 6|225 465 240 470 250 480 256 492 5
346 132 362 153 3|342 188 350 175 363 160 375 158 384 148 382 134 4|341 225 348 215 357 205 4|380 188 398 187 405 191 4|340 245 352 235 372 227 388 224 5|340 249 355 248 372 256 385 264 3.5|370 281 369 308 360 318 340 328 6|362 325 378 317 388 311 4|340 380 355 375 375 367 390 362 405 355 4|340 367 355 363 370 360 398 359 4
38 262 41 297 4|15 473 35 452 60 433 8|9 420 11 472 7`)
const leaf = ([x0, y0, x1, y1, width]) => {
  const length = Math.hypot(x1 - x0, y1 - y0)
  const nx = (-(y1 - y0) / length) * width
  const ny = ((x1 - x0) / length) * width
  const mx = (x0 + x1) / 2
  const my = (y0 + y1) / 2
  return `<path d="M${x0} ${y0}Q${mx + nx} ${my + ny} ${x1} ${y1}Q${mx - nx} ${my - ny} ${x0} ${y0}Z"/>`
}
const twig = (p) => stroke(p.slice(0, -1).join(' '), p.at(-1))

/**
 * Was vor Wand, Fenster und Boden steht: Polster oder Leder, dazu Metall und Topf. Die Umrisse sind auf zwei,
 * drei Punkte genau, den Rest macht `cutOut` in den Ausschnitten `crops`.
 */
const THINGS = {
  oberkoerper: {
    pads: areas(`1132 602 1215 600 1225 607 1231 622 1226 635 1130 776 1120 778 1107 770 1106 752 1090 749 1012 744 1020 732 1052 692 1094 637 1115 610
845 755 857 746 882 744 970 742 1015 744 1090 749 1106 755 1106 780 1100 784 960 791 850 784 845 777`),
    metal: areas(`850 784 960 791 1097 784 1118 778 1130 777 1227 634 1229 637 1145 765 1158 802 1175 820 1190 872 1250 880 1250 900 1240 905 1215 905 1200 898 1104 885 1104 866 1145 870 1136 845 1122 825 1080 827 1060 814 1000 819 965 823 948 840 938 870 930 910 1001 922 1000 950 970 956 958 955 842 931 842 906 878 903 890 845 903 816 880 812 880 795 850 788`),
    front: areas(`0 640 0 622 22 617 52 620 72 634 82 650 92 630 100 621 135 626 150 636 158 650 160 630 163 626 200 631 209 642 213 632 216 630 250 634 259 646 262 634 266 632 290 636 299 648 302 636 306 635 325 638 333 650 336 640 340 638 354 641 360 650 362 642 366 640 380 642 388 656 390 676 420 678 440 680 455 680 475 680 500 678 526 677 531 690 531 700 539 700 539 1025 534 1032 485 1032 485 1019 440 1076 400 1126 360 1178 330 1216 303 1254 0 1254`),
    // Wie viel Licht jede Fläche des Polsters abends bekommt: hell = nach oben gewandt
    faces:
      '<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="600" x2="0" y2="750"><stop stop-color="#e6e6e6"/><stop offset="1" stop-color="#7a7a7a"/></linearGradient>' +
      face('1005 750 1050 690 1092 636 1114 606 1130 598 1218 597 1223 606 1200 640 1160 697 1121 752', 'url(#g)') +
      face('1223 606 1236 622 1230 638 1130 782 1100 775 1100 756 1121 752 1160 697 1200 640', '#4a4a4a') +
      face('842 758 852 740 1010 738 1104 748 1108 757 955 762', '#f0f0f0') +
      face('842 757 953 762 953 796 842 788', '#808080') +
      face('953 762 1110 757 1110 788 953 796', '#5c5c5c'),
    leather: [1.02, 1.03, 1.1],
    // Wo die Geräte den Boden berühren, und die weichen Schatten darunter
    feet: [[302, 1254], [485, 1031], [538, 1031], [539, 700], [842, 700], [843, 938], [960, 957], [1002, 950], [1100, 893], [1253, 906]],
    shadow: ellipse(1040, 905, 190, 34) + ellipse(925, 950, 95, 13) + ellipse(1180, 903, 85, 11),
    // Durch diese Lücke im Regal sieht man den Boden. Abends liegt auch dort keine Sonne.
    gap: area('445 806 484 788 484 866 447 866'),
    crops: [[820, 580, 1254, 975], [0, 600, 560, 740], [280, 740, 560, 1254]],
  },
  unterkoerper: {
    pads: areas(`1060 631 1088 633 1101 637 1106 643 1104 651 1099 653 1079 679 1070 668 1032 663 1032 659 1039 649 1054 634
1032 664 1068 668 1079 680 999 777 994 779 981 771 957 761 950 754 951 745 961 734 1023 668
859 756 875 752 917 750 948 756 975 767 985 780 981 789 970 793 921 789 861 781 856 774 857 762`),
    metal:
      areas(`601 597 561 814 583 816 620 616
548 816 592 816 592 822 548 822
578 551 592 545 600 545 612 557 620 566 672 628 698 662 716 676 727 684 795 766 812 780 828 800 844 822 842 832 786 832 786 826 801 820 776 797 697 703 634 636 600 592 578 565
602 676 650 676 650 688 602 688
702 562 706 560 792 565 798 570 798 580 778 660 770 664 700 663 684 650 683 640 697 578
826 671 838 671 838 680 826 680
616 566 680 571 692 584 690 598 636 590 620 580
666 590 683 597 679 640 668 630
666 558 676 550 690 560 698 576 696 592 690 612 658 576 672 572
636 550 641 547 649 554 658 568 652 568 644 558
766 662 774 664 790 680 842 744 856 758 852 765 846 780 836 770 826 768 782 722 752 692
698 662 766 662 778 680 752 692 738 694 733 700 722 684
752 692 762 710 780 720 776 700
710 718 726 734 716 790 698 776
588 786 698 777 708 791 704 795 584 803
684 806 722 806 722 811 684 811
698 792 706 792 704 808 694 808
706 791 780 798 800 818 704 808
826 798 917 805 1022 813 1061 812 1062 833 1068 834 1068 838 1032 838 1020 833 1016 843 1000 842 1010 832 917 822 900 825 870 822 826 816
848 780 990 792 1010 790 1012 804 1006 808 985 812 900 806 848 797 836 800 824 800
806 782 836 770 844 778 852 796 826 798 814 798 804 792
1102 652 1104 657 1085 688 1041 749 1040 757 1036 760 1050 812 1031 812 1023 771 1004 791 997 785 1023 754 1079 680 1099 652`) +
      ellipse(657, 680, 43, 50) + ellipse(795, 676, 34, 45) +
      stroke('848 780 845 773 863 728 870 722 902 722 912 730 917 749', 6) +
      stroke('932 734 957 736 966 742 986 782 994 793 1001 793 1022 764', 7),
    front: areas(`0 802 24 786 60 785 100 788 114 793 112 900 108 1010 80 1025 0 1034
0 600 24 600 24 800 0 800`),
    faces:
      '<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="632" x2="0" y2="768"><stop stop-color="#e6e6e6"/><stop offset="1" stop-color="#808080"/></linearGradient>' +
      face('1026 661 1050 628 1092 628 1098 637 1070 667 1032 662', 'url(#g)') +
      face('1098 637 1112 641 1108 654 1080 684 1070 667', '#4a4a4a') +
      face('945 755 950 742 1024 662 1070 668 988 768 980 774 955 764', 'url(#g)') +
      face('1070 668 1084 679 1000 782 985 776 988 768', '#464646') +
      face('852 765 860 750 918 745 976 764 985 773 940 770 890 766', '#f0f0f0') +
      face('852 764 890 766 940 770 985 773 990 794 920 794 850 786', '#6c6c6c'),
    leather: [1.2, 1.15, 1.12],
    feet: [[0, 1034], [80, 1026], [109, 1010], [110, 700], [547, 700], [548, 822], [592, 822], [684, 811], [780, 826], [842, 832], [1020, 834], [1068, 838]],
    shadow: ellipse(800, 828, 250, 17) + ellipse(570, 823, 34, 6) + ellipse(1040, 838, 40, 7) + ellipse(50, 1032, 70, 16),
    black: true,
    sure:
      stroke('846 776 852 760 857 740 862 729 870 722 902 722 910 728 914 740 917 749', 3) +
      stroke('933 733 950 735 962 739 970 748 978 762 986 777 993 789', 3),
    crops: [[535, 530, 1125, 860], [0, 580, 130, 1050]],
  },
}
const WALL = area('600 294 1254 294 1254 789.5 600 789.5')
const EDGE = area('557.5 294 600 294 600 789.5 557.5 789.5')
const NICHE = area('505 294 557.5 294 557.5 789.5 505 789.5')
const FLOOR = area('505 790 1254 790 1254 1254 0 1254 0 960 113 936 290 868 345 846 445 806')
const CEILING = area('440 0 1254 0 1254 291 600 291 578 291 500 110')
/** Alles links davon ist Fensterfront. */
const WINDOW = area('0 0 440 0 500 110 505 135 505 806 445 806 345 846 290 868 113 936 0 975')

// ---------------------------------------------------------------- Fotos laden

async function load(name) {
  const raw = await sharp(`${FROM}${name}.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  if (raw.info.width !== N || raw.info.height !== N) throw new Error(`${name}: erwartet sind ${N} × ${N} Bildpunkte`)
  const rgb = [0, 1, 2].map((c) => {
    const o = new Float32Array(SIZE)
    for (let i = 0; i < SIZE; i++) o[i] = raw.data[i * 3 + c] / 255
    return o
  })
  const grey = rgb[0].map((r, i) => 0.3 * r + 0.59 * rgb[1][i] + 0.11 * rgb[2][i])
  const light = rgb.map((c) => c.map(toLight))
  return { name, rgb, grey, light }
}

// ---------------------------------------------------------------- Der Olivenbaum

/**
 * Stellt den Baum frei. Vor den dunklen Rahmen ist das leicht: Die Rahmen sind senkrecht, jede Spalte
 * hat ihre eigene Farbe, und was heller und gelber ist, ist Blatt. Vor den Scheiben ist es Laub vor Laub.
 * Dort entscheiden viele kleine Entscheidungsbäume, gelernt an den Blättern vor den Rahmen, an den
 * nachgezeichneten Blättern und an Scheiben, vor denen kein Zweig hängt. Dabei hilft, dass der Baum in
 * beiden Fotos gleich ist, das Laub draußen aber nicht.
 */
async function treeOf(photos) {
  const WIDE = 440
  const TOP = 100
  const LOW = 640
  const panes = await maskOf(PANES, BARS)
  const around = await maskOf(TREE)
  const drawn = await maskOf(LEAVES.map(leaf).join('') + TWIGS.map(twig).join(''))
  const random = dice(1254)

  const frames = photos.map(({ rgb, grey }) => {
    const plate = [0, 1, 2].map(() => new Float32Array(SIZE))
    for (let x = 0; x < WIDE; x++) {
      for (let y = TOP; y < LOW; y += 6) {
        const column = []
        for (let k = -130; k <= 130; k += 3) {
          const at = y + k
          if (at >= 4 && at <= 615) column.push(at * N + x)
        }
        column.sort((p, q) => grey[p] - grey[q])
        const part = column.slice(Math.floor(column.length * 0.2), Math.ceil(column.length * 0.4))
        for (let c = 0; c < 3; c++) {
          const mean = part.reduce((s, i) => s + rgb[c][i], 0) / part.length
          for (let d = 0; d < 6; d++) plate[c][(y + d) * N + x] = mean
        }
      }
    }
    const over = new Float32Array(SIZE)
    for (let y = TOP; y < LOW; y++) {
      for (let x = 0; x < WIDE; x++) {
        const i = y * N + x
        if (around[i] < 0.5) continue
        const d = [0, 1, 2].map((c) => rgb[c][i] - plate[c][i])
        const lighter = 0.3 * d[0] + 0.59 * d[1] + 0.11 * d[2]
        const yellower = d[1] - d[2]
        // An den blanken Metallkanten zählt nur die Farbe.
        const steel = (x > 43 && x < 52) || (x > 276 && x < 290) || (x > 416 && x < 428)
        over[i] = ramp(0.035, 0.12, steel ? yellower * 1.3 : Math.max(lighter * 1.1, yellower * 1.3))
      }
    }
    return { over, plate }
  })

  // Merkmale je Bildpunkt aus beiden Fotos. Das zweite liegt im Baum einen Punkt höher.
  const moved = (a) => a.map((_, i) => a[i - N >= 0 ? i - N : i])
  const features = []
  const greys = [photos[0].grey, moved(photos[1].grey)]
  photos.forEach(({ rgb }, k) => {
    const [r, g, b] = k ? rgb.map(moved) : rgb
    const l = greys[k]
    const full = r.map((v, i) => (Math.max(v, g[i], b[i]) - Math.min(v, g[i], b[i])) / (Math.max(v, g[i], b[i]) + 0.06))
    const hue = r.map((v, i) => (g[i] - b[i]) / (v + 0.05))
    const rough = (n) => {
      const m = box(l, n)
      return box(times(l, l), n).map((v, i) => Math.sqrt(Math.max(0, v - m[i] * m[i])))
    }
    features.push(l, full, hue, box(l, 2), box(full, 2), box(hue, 2), box(l, 7), box(full, 7), rough(1), rough(4))
  })
  const [a, b] = greys
  for (const r of [2, 4]) {
    const ma = box(a, r)
    const mb = box(b, r)
    const ab = box(times(a, b), r)
    const aa = box(times(a, a), r)
    const bb = box(times(b, b), r)
    features.push(ma.map((_, i) => (ab[i] - ma[i] * mb[i]) / Math.sqrt((aa[i] - ma[i] ** 2 + 3e-4) * (bb[i] - mb[i] ** 2 + 3e-4))))
  }
  const apart = a.map((v, i) => Math.abs(v - b[i]))
  features.push(a.map((v, i) => v - b[i]), apart, box(apart, 3))

  const inPane = box(panes.map((v) => (v > 0.98 ? 1 : 0)), 2)
  const nearPane = box(panes, 1)
  const yes = []
  const no = []
  for (let y = 4; y < 1240; y++) {
    for (let x = 0; x < 500; x++) {
      const i = y * N + x
      const steel = (x > 40 && x < 52) || (x > 276 && x < 286)
      if (nearPane[i] < 0.02 && !steel && frames[0].over[i] > 0.95 && frames[1].over[i - N] > 0.95) yes.push(i)
      if (drawn[i] > 0.95 && nearPane[i] > 0.5) yes.push(i, i, i)
      if (inPane[i] > 0.999 && around[i] < 0.01 && y < 620) no.push(i)
    }
  }
  const pick = (from, n) => Array.from({ length: n }, () => from[Math.floor(random() * from.length)])
  const spots = [...pick(yes, 9000), ...pick(no, 9000)]
  const isLeaf = (k) => (k < 9000 ? 1 : 0)
  const grow = (some, depth) => {
    const leaves = some.reduce((s, k) => s + isLeaf(k), 0)
    const share = leaves / some.length
    if (depth === 0 || some.length < 14 || share < 0.01 || share > 0.99) return share
    let best = null
    let least = Infinity
    for (let t = 0; t < 7; t++) {
      const f = Math.floor(random() * features.length)
      for (let u = 0; u < 5; u++) {
        const edge = features[f][spots[some[Math.floor(random() * some.length)]]]
        let n = 0
        let s = 0
        for (const k of some) {
          if (features[f][spots[k]] >= edge) continue
          n++
          s += isLeaf(k)
        }
        const rest = some.length - n
        if (n < 5 || rest < 5) continue
        const mixed = s * (1 - s / n) + (leaves - s) * (1 - (leaves - s) / rest)
        if (mixed < least) {
          least = mixed
          best = { f, edge }
        }
      }
    }
    if (!best) return share
    const under = some.filter((k) => features[best.f][spots[k]] < best.edge)
    const above = some.filter((k) => features[best.f][spots[k]] >= best.edge)
    return { ...best, under: grow(under, depth - 1), above: grow(above, depth - 1) }
  }
  const all = spots.map((_, k) => k)
  const votes = Array.from({ length: 40 }, () => grow(pick(all, 9000), 13))
  const guess = new Float32Array(SIZE)
  for (let y = TOP; y < LOW; y++) {
    for (let x = 0; x < WIDE; x++) {
      const i = y * N + x
      if (around[i] < 0.02) continue
      let sum = 0
      for (let node of votes) {
        while (typeof node === 'object') node = features[node.f][i] < node.edge ? node.under : node.above
        sum += node
      }
      guess[i] = sum / votes.length
    }
  }

  const learned = hug(a, guess, 2, 1e-3)
  const traced = hug(a, drawn, 3, 1e-3)
  const nearEdge = box(panes, 1, true, false)
  const matte = new Float32Array(SIZE)
  for (let i = 4; i < SIZE - 4; i++) {
    if (around[i] < 0.01) continue
    const glass = Math.max(ramp(0.3, 0.62, traced[i]), 0.85 * ramp(0.62, 0.8, learned[i]))
    const frame = frames[0].over[i]
    if (nearEdge[i] < 0.01) {
      matte[i] = around[i] * frame
      continue
    }
    // Direkt an der Kante einer Scheibe zählt nur, was auch daneben Blatt ist.
    const f = frames[0].over
    const beside = Math.max((f[i - 2] + f[i - 3] + f[i - 4]) / 3, (f[i + 2] + f[i + 3] + f[i + 4]) / 3)
    matte[i] = around[i] * Math.max(glass * panes[i], (1 - panes[i]) * Math.min(frame, Math.max(glass, ramp(0.4, 0.8, beside))))
  }
  // Feine senkrechte Lücken schließen, feine senkrechte Striche entfernen (Reste der Rahmenkanten)
  const closed = matte.map((v, i) => Math.max(v, Math.min(Math.max(matte[i - 1] ?? 0, matte[i - 2] ?? 0), Math.max(matte[i + 1] ?? 0, matte[i + 2] ?? 0))))
  const wide = box(closed, 3, true, false)
  const tree = closed.map((v, i) => v * ramp(0.16, 0.42, wide[i]))
  // Die Strebe hinter der Zweigspitze gehört nicht zum Baum: Sie ist dunkler als jedes Blatt.
  const strut = await maskOf(stroke('384 332 432 369', 13))
  for (let i = 0; i < SIZE; i++) tree[i] *= 1 - strut[i] * (1 - ramp(0.24, 0.36, a[i]))
  return { panes, frames, trees: [tree, tree.map((_, i) => tree[i + N] ?? 0)] }
}

// ---------------------------------------------------------------- Das Sonnenlicht herausrechnen

/**
 * Trennt das Foto in Material und Licht. `base` ist der leere Raum ohne Sonnenflecken, `fore` sind die Geräte
 * für sich, `thing` sagt, wie viel vom Gerät ein Bildpunkt zeigt. `lift` ist, wie viel heller die Sonne ihn
 * macht, im Logarithmus (0 = gar nicht).
 */
async function withoutSun(photo) {
  const { light } = photo
  const things = THINGS[photo.name]
  const [pads, metal] = await Promise.all([things.pads, things.metal + things.front].map((shape) => maskOf(shape)))
  if (things.black) {
    // Das Gerät ist schwarz: Was in seinem Umriss nach Holz in der Sonne aussieht, ist die Wand dahinter.
    const [r, , b] = photo.rgb
    const wood = box(r.map((v, i) => (v > 0.42 && (v - b[i]) / v > 0.66 && pads[i] === 0 ? 1 : 0)), 1)
    for (let i = 0; i < SIZE; i++) metal[i] *= 1 - ramp(0.5, 0.8, wood[i])
  }
  const sure = await maskOf(things.sure ?? '')
  let thing = pads.map((v, i) => Math.max(v, metal[i]))
  for (const crop of things.crops) thing = cutOut(photo, thing, sure, crop)
  // Am Saum mischt das Foto beide Seiten. Dort gilt weder die Farbe des Geräts noch die der Wand.
  const free = box(thing.map((v) => (v > 0.02 ? 1 : 0)), 3).map((v) => (v > 0 ? 0 : 1))
  const cut = async (shape) => {
    const m = await maskOf(shape)
    return { whole: m, inside: m.map((v, i) => v * free[i]) }
  }
  const [wall, edge, niche, floor] = await Promise.all([WALL, EDGE, NICHE, FLOOR].map(cut))

  const shine = light[0].map((r, i) => brightness(r, light[1][i], light[2][i]))
  const log = shine.map((v) => Math.log(v + 0.0015))
  const color = light.map((c) => c.map((v, i) => (v + 0.0004) / (shine[i] + 0.0012)))
  const lift = new Float32Array(SIZE) // so viel heller macht die Sonne, im Logarithmus
  const grain = new Float32Array(SIZE) // Maserung ohne Licht
  const boards = new Float32Array(SIZE)
  const base = light.map((c) => c.slice())
  const fore = light.map((c) => c.slice()) // die Geräte für sich

  // Wand: Die Maserung läuft senkrecht, die Sonnenflecken fallen schräg.
  for (const [part, from, to, along, degree] of [[wall, 325, 415, 13, 2], [edge, 300, 360, 5, 1], [niche, 300, 360, 5, 1]]) {
    const m = part.inside
    const columns = new Float32Array(N).fill(NaN)
    for (let x = 0; x < N; x++) {
      let sum = 0
      let n = 0
      for (let y = from; y < to; y++) {
        if (m[y * N + x] < 0.9) continue
        sum += log[y * N + x]
        n++
      }
      if (n) columns[x] = sum / n
    }
    for (let x = 0; x < N; x++) {
      if (Number.isNaN(columns[x])) continue
      let sum = 0
      let weight = 0
      for (let d = -45; d <= 45; d++) {
        const v = columns[x + d]
        if (v === undefined || Number.isNaN(v)) continue
        const w = Math.exp((-d * d) / 800)
        sum += w * v
        weight += w
      }
      for (let y = 294; y < 790; y++) if (m[y * N + x] > 0.02) boards[y * N + x] = columns[x] - sum / weight
    }
    // Zweimal: Was beim ersten Mal an den Kanten der Flecken übrig bleibt, nimmt der zweite Durchgang mit.
    let rest = log.map((v, i) => v - boards[i])
    const glow = new Float32Array(SIZE)
    for (let round = 0; round < 3; round++) {
      const s = smear(smear(rest, m, 1, 0.53, along), m, -0.53, 1, round ? 1 : 1.6)
      for (let i = 0; i < SIZE; i++) {
        glow[i] += s[i]
        rest[i] -= s[i]
      }
    }
    const shade = floorOf(glow, m, degree)
    // In der Sonne sind die Unterschiede im Holz anders als im Schatten. Danach sind sie überall gleich.
    const strength = softInside(rest.map((v) => Math.abs(v)), m, 26)
    for (let i = 0; i < SIZE; i++) {
      if (m[i] < 0.02) continue
      lift[i] = Math.max(0, glow[i] - shade[i])
      grain[i] = rest[i] * clamp(0.12 / (strength[i] + 0.01), 0.55, 1.5) + boards[i]
    }
    // Die Farbe des Holzes kommt aus dem Schatten: Je dunkler die Maserung, desto röter.
    const tones = Array.from({ length: 24 }, () => [0, 0, 0, 0])
    const calm = quantile(lift, m, 0.45) + 0.02
    for (let i = 0; i < SIZE; i++) {
      if (m[i] < 0.98 || lift[i] > calm) continue
      const t = tones[clamp(Math.floor((grain[i] + 0.6) * 20), 0, 23)]
      for (let c = 0; c < 3; c++) t[c] += color[c][i]
      t[3]++
    }
    const known = tones.map((t, k) => ({ k, n: t[3], c: t.slice(0, 3).map((v) => v / Math.max(1, t[3])) })).filter((t) => t.n > 150)
    const toneAt = (g, c) => {
      const at = (g + 0.6) * 20 - 0.5
      const after = known.find((t) => t.k >= at) ?? known.at(-1)
      const before = known.findLast((t) => t.k <= at) ?? known[0]
      const f = after.k === before.k ? 0 : (at - before.k) / (after.k - before.k)
      return before.c[c] + (after.c[c] - before.c[c]) * f
    }
    for (let i = 0; i < SIZE; i++) {
      if (m[i] < 0.02) continue
      const y = Math.exp(shade[i] + grain[i])
      for (let c = 0; c < 3; c++) base[c][i] = y * toneAt(grain[i], c)
    }
  }

  // Boden: Die Flecken liegen fast waagerecht, die Spiegelungen der Fenster stehen senkrecht darin.
  {
    const m = floor.inside
    const rest = log.slice()
    const glow = new Float32Array(SIZE)
    for (const [dx, dy, along, across] of [[1, 0.1, 16, 2], [1, 0.1, 12, 1.2], [0, 1, 26, 3.5], [1, 0.12, 9, 0.8]]) {
      const s = smear(smear(rest, m, dx, dy, along), m, -dy, dx, across)
      for (let i = 0; i < SIZE; i++) {
        glow[i] += s[i]
        rest[i] -= s[i]
      }
    }
    const shade = floorOf(glow, m, 2)
    // Die Farbe des Steins kommt aus dem Schatten.
    const calm = quantile(glow.map((v, i) => v - shade[i]), m, 0.4) + 0.02
    const dim = m.map((v, i) => (glow[i] - shade[i] < calm ? v : 0.002 * v))
    const tint = color.map((c) => softInside(c, dim, 70))
    for (let i = 0; i < SIZE; i++) {
      if (m[i] < 0.02) continue
      lift[i] = Math.max(0, glow[i] - shade[i])
      grain[i] = rest[i]
      // Schatten unter den Geräten bleiben, nur Helleres wird zurückgenommen.
      const y = Math.exp(Math.min(glow[i], shade[i] + 0.1 * Math.min(1, lift[i])) + rest[i] * 0.85)
      for (let c = 0; c < 3; c++) base[c][i] = y * tint[c][i]
    }
  }

  // Polster: glattes Leder, das Licht ist alles, was sich langsam ändert.
  {
    const core = pads.map((v, i) => (v > 0.5 && metal[i] < 0.5 && thing[i] > 0.98 ? 1 : 0))
    const reach = core.map((v, i) => Math.max(v, 0.5 * pads[i]))
    const logs = light.map((c) => c.map((v) => Math.log(v + 0.0015)))
    const glow = softInside(log, core, 4)
    const shade = floorOf(glow, reach, 1)
    const calm = quantile(glow.map((v, i) => v - shade[i]), core, 0.35)
    const dim = core.map((v, i) => (glow[i] - shade[i] <= calm ? v : 0))
    for (let c = 0; c < 3; c++) {
      const g = softInside(logs[c], core, 4)
      // Überall derselbe Farbton, nur die Helligkeit folgt der glatten Fläche.
      const tint = g.map((v, i) => v - glow[i])
      const tone = quantile(tint, dim, 0.5)
      for (let i = 0; i < SIZE; i++) {
        if (pads[i] < 0.05) continue
        const t = ramp(0.05, 0.35, glow[i] - shade[i])
        fore[c][i] = Math.exp(logs[c][i] - t * (glow[i] - shade[i]) - tint[i] + tone)
      }
    }
    for (let i = 0; i < SIZE; i++) if (pads[i] >= 0.05) lift[i] = Math.max(0, glow[i] - shade[i]) * pads[i]
  }

  // Beide Seiten bis über den Saum hinaus fortsetzen: das Gerät von innen, Wand und Boden von außen. Gemischt
  // wird erst im neuen Licht. So bleibt kein heller Saum von der Sonne stehen.
  const solid = thing.map((v, i) => (v > 0.985 && (pads[i] > 0.5 || metal[i] > 0.5) ? 1 : 0))
  // Was knapp neben dem Umriss des Polsters liegt, ist auch Polster.
  const padded = spreadOut(pads.map((v, i) => (v > 0.5 && metal[i] < 0.5 ? 1 : 0)), solid, [[0.8], [1.6], [3]]).map((v, i) => (thing[i] > 0 && v > 0.5 ? 1 : 0))
  const darkest = light.map((c) => lowest(c, 2))
  for (let c = 0; c < 3; c++) {
    const wider = spreadOut(fore[c], solid, [[0.8], [1.6], [3]])
    for (let i = 0; i < SIZE; i++) {
      if (solid[i]) continue
      // Dunkle Fugen und Gummifüße bleiben dunkel. Am schwarzen Gerät liefen sonst auch Glanzlichter über.
      const most = things.black ? darkest[c][i] * 1.8 + 0.002 : light[c][i]
      fore[c][i] = padded[i] ? wider[i] : Math.min(wider[i], most)
    }
  }
  for (const [part, steps] of [
    // Die Maserung läuft senkrecht, also wird das Holz senkrecht fortgesetzt.
    [wall, [[5, false, true], [14, false, true], [6], [24], [80]]],
    [edge, [[5, false, true], [14, false, true], [6], [24], [80]]],
    [niche, [[5, false, true], [14, false, true], [6], [24], [80]]],
    [floor, [[3], [8], [24], [80]]],
  ]) {
    const known = part.inside.map((v) => (v > 0.97 ? 1 : 0))
    const wider = [...base, lift].map((values, k) => spreadOut(values, known, k === 3 ? [[3], [8], [24], [80]] : steps))
    for (let i = 0; i < SIZE; i++) {
      if (part.whole[i] < 0.5 || known[i]) continue
      for (let c = 0; c < 3; c++) base[c][i] = wider[c][i]
      if (thing[i] < 0.5) lift[i] = wider[3][i]
    }
  }
  return { base, fore, lift, pads: padded, metal, thing, wall, edge, niche, floor }
}

// ---------------------------------------------------------------- Neues Licht

/** So weit unten im Bild sitzt die Lichtleiste, so weit unten beginnt der Boden. */
const LED_AT = 292
const FLOOR_AT = 790
/** Links davon ist Fensterfront. */
const FRONT_END = 505

/** Helles läuft weich aus, statt abzureißen. */
const film = (v) => (v < 0.5 ? v : 0.5 + 0.5 * (1 - Math.exp((-(v - 0.5)) / 0.5)))
/** Drei Farbanteile auf einmal */
const three = (make) => [0, 1, 2].map(make)
const empty = () => three(() => new Float32Array(SIZE))

/** Langsame, unregelmäßige Schwankung zwischen −1 und 1. Jede Größe hat Breite, Höhe und Gewicht. */
function clouds(seed, sizes) {
  const random = dice(seed)
  const o = new Float32Array(SIZE)
  for (const [wide, high, weight] of sizes) {
    const cols = Math.ceil(N / wide) + 2
    const rows = Math.ceil(N / high) + 2
    const grid = Float32Array.from({ length: cols * rows }, () => random() * 2 - 1)
    for (let y = 0; y < N; y++) {
      const gy = Math.floor(y / high)
      const fy = ramp(0, 1, y / high - gy)
      for (let x = 0; x < N; x++) {
        const gx = Math.floor(x / wide)
        const fx = ramp(0, 1, x / wide - gx)
        const p = gy * cols + gx
        const top = grid[p] * (1 - fx) + grid[p + 1] * fx
        const low = grid[p + cols] * (1 - fx) + grid[p + cols + 1] * fx
        o[y * N + x] += weight * (top * (1 - fy) + low * fy)
      }
    }
  }
  return o
}

/** Entfernt kleine Inseln aus einer Maske: einzelne Blattreste, die sonst in der Luft hingen. */
function connected(mask, edge, least) {
  const o = mask.slice()
  const seen = new Uint8Array(SIZE)
  for (let start = 0; start < SIZE; start++) {
    if (seen[start] || mask[start] < edge) continue
    seen[start] = 1
    const island = [start]
    for (let k = 0; k < island.length; k++) {
      const i = island[k]
      for (const j of [i - 1, i + 1, i - N, i + N, i - N - 1, i - N + 1, i + N - 1, i + N + 1]) {
        if (j < 0 || j >= SIZE || seen[j] || mask[j] < edge) continue
        seen[j] = 1
        island.push(j)
      }
    }
    if (island.length >= least) continue
    // Auch der weiche Saum ringsum verschwindet.
    for (const i of island) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) o[i + y * N + x] = 0
  }
  return o
}

/** Das Laub draußen als Umriss: 0 = Baum, 1 = Himmel dahinter. Im Foto ist hell, wo die Sonne durchkommt. */
function treesOf(shine, glass) {
  const fine = softInside(shine, glass, 1.5)
  const coarse = softInside(shine, glass, 10)
  const wide = softInside(shine, glass, 60)
  return glass.map((g, i) => (g > 0 ? ramp(0.35, 1.7, (0.45 * fine[i] + 0.55 * coarse[i]) / (0.5 * wide[i] + 0.09)) : 0))
}

/** Was beide Fassungen brauchen: Flächen, Rahmen der Fenster und wie hell es draußen ist */
async function roomOf(photo, parts, tree, panes) {
  const { light } = photo
  const { wall, edge, niche, floor, thing } = parts
  const [ceiling, front] = await Promise.all([maskOf(CEILING), maskOf(WINDOW)])
  const room = wall.whole.map((v, i) => Math.max(v, edge.whole[i], niche.whole[i]))
  const frame = front.map((v, i) => v * (1 - Math.max(room[i], floor.whole[i])) * (1 - thing[i]))
  const shine = light[0].map((r, i) => brightness(r, light[1][i], light[2][i]))
  const wider = box(panes, 1)
  const glass = panes.map((v, i) =>
    i % N < FRONT_END && front[i] > 0 ? Math.max(v, ramp(0.05, 0.6, wider[i])) * (1 - thing[i]) * (1 - floor.whole[i]) : 0,
  )
  // Halb durchsichtige Blätter wären vor dem neuen Hintergrund nur Flecken, deshalb etwas fester.
  const smooth = connected(box(tree, 1), 0.3, 170)
  const leaves = smooth.map((v, i) => (i % N < FRONT_END ? ramp(0.16, 0.84, v) * (1 - thing[i]) : 0))
  // Vor den Scheiben mischt sich am Blattrand das Gold von draußen hinein. Dort gilt höchstens die Farbe innen.
  const core = box(leaves, 1).map((v) => (v > 0.93 ? 1 : 0))
  const open = box(panes, 2)
  const foliage = light.map((c) => {
    const inner = spreadOut(softInside(c, core, 1.2), core, [[1.2], [2.4]])
    return c.map((v, i) => (leaves[i] > 0 ? v + (Math.min(v, inner[i] * 1.12) - v) * open[i] : v))
  })
  return { ceiling, room, frame, shine, glass, leaves, foliage }
}

/** Der Abend: Draußen ist blaue Stunde, drinnen leuchtet die Leiste die Holzwand hinunter. */
async function evening(photo, parts, space) {
  const { name } = photo
  const { base, fore, pads, thing, wall, edge, niche, floor } = parts
  const { ceiling, room, frame, shine, glass, leaves, foliage } = space
  const things = THINGS[name]
  const uneven = clouds(7, [[210, 420, 0.6], [90, 260, 0.4]])

  // Erst der leere Raum. So stark trifft die Leiste die Wand, je nach Abstand darunter. Am linken Ende der
  // Leiste läuft es aus.
  const wash = (d, x) => {
    const start = ramp(-0.9, 1, (x - 600) / (d * 0.55 + 14))
    return (13 / (1 + (d / 95) ** 1.75) + 15 * Math.exp(-d / 20)) * (0.12 + 0.88 * start) + 0.24
  }
  const back = empty()
  for (let i = 0; i < SIZE; i++) {
    const y = Math.floor(i / N)
    const x = i % N
    let k = [0.42, 0.42, 0.42]
    if (ceiling[i] > 0) {
      const e = 0.32 + 0.75 * Math.exp(-(LED_AT - y) / 80) * ramp(480, 760, x)
      const own = [e, e * 0.97, e * 0.92]
      k = k.map((v, c) => v + (own[c] - v) * ceiling[i])
    }
    if (room[i] > 0) {
      const d = Math.max(0, y - LED_AT)
      let e = wash(d, x) * (1 + 0.09 * uneven[i])
      if (edge.whole[i] > 0.5) e = 0.34 + 0.85 * Math.exp(-d / 150)
      if (niche.whole[i] > 0.5) e = 0.36 + 0.5 * Math.exp(-d / 170)
      // Nahe der Leiste wird das Holz goldener.
      const gold = ramp(1, 16, e)
      k = [e * 0.97, e * (1.04 + 0.2 * gold), e * (1.16 + 0.42 * gold)]
    }
    if (floor.whole[i] > 0) {
      // Beton ist grau. Das Braun im Foto kommt vom Licht der tiefen Sonne.
      const e = (0.36 + 0.95 * Math.exp(-(y - FLOOR_AT) / 105)) * (0.5 + 0.5 * ramp(250, 720, x))
      const grey = brightness(base[0][i], base[1][i], base[2][i])
      for (let c = 0; c < 3; c++) back[c][i] = (base[c][i] * 0.55 + grey * [1.16, 0.98, 0.76][c] * 0.45) * e
      continue
    }
    // Die Rahmen verlieren den Glanz der Sonne.
    const dull = 0.3 * Math.min(shine[i], 0.06 + 0.12 * Math.max(0, shine[i] - 0.06))
    for (let c = 0; c < 3; c++) back[c][i] = base[c][i] * k[c] * (1 - frame[i]) + dull * [1.02, 1, 1.02][c] * frame[i]
  }

  // Die Leiste selbst und ihr Schein
  const strip = new Float32Array(SIZE)
  ;[0.45, 1, 1, 1, 0.5].forEach((v, k) => strip.fill(v, (LED_AT - 2 + k) * N + 600, (LED_AT - 1 + k) * N))
  const halos = [[5, 0.36], [24, 0.3], [80, 0.2]].map(([sigma, share]) => soft(strip, sigma).map((v) => v * share))
  const halo = halos[0].map((v, i) => v + halos[1][i] + halos[2][i])
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < SIZE; i++) {
      back[c][i] += halo[i] * [1, 0.62, 0.28][c]
      back[c][i] += ([1.2, 0.84, 0.5][c] - back[c][i]) * strip[i]
    }
  }

  // Die Geräte: Oberseiten bekommen das Licht der Leiste, Seiten nur, was der Raum zurückwirft.
  const faces = soft(await maskOf(things.faces), 1.2)
  const rim = soft(thing.map((v, i) => clamp(v - (thing[i - 3 * N] ?? 0))), 0.8)
  const gap = soft(await maskOf(things.gap ?? ''), 0.8)
  const ahead = empty()
  for (let i = 0; i < SIZE; i++) {
    if (thing[i] <= 0) continue
    const x = i % N
    const y = Math.floor(i / N)
    const lit = x > 560 && y > 540 && y < 830 ? rim[i] * thing[i] : 0
    const own = pads[i] > 0.5 ? things.leather.map((v) => v * (0.12 + faces[i])) : [0.32, 0.31, 0.315]
    const s = brightness(fore[0][i], fore[1][i], fore[2][i])
    const dim = Math.min(s, 0.07 + 0.06 * s)
    for (let c = 0; c < 3; c++) ahead[c][i] = (fore[c][i] + (dim * [1.55, 0.88, 0.58][c] - fore[c][i]) * gap[i]) * own[c] + [1, 0.6, 0.28][c] * (0.07 * lit + 0.25 * halo[i])
  }

  // Draußen: Die Bäume stehen dunkel vor tiefem Blau, nach unten wird es heller.
  const outside = treesOf(shine, glass)
  const out = back.map((c, k) => c.map((v, i) => v + (ahead[k][i] - v) * thing[i]))
  for (let i = 0; i < SIZE; i++) {
    if (glass[i] <= 0 && leaves[i] <= 0) continue
    const y = Math.floor(i / N)
    const low = ramp(0, 800, y)
    const open = outside[i]
    const deep = 0.86 + 0.24 * uneven[i]
    // Sehr helle Blätter leuchten nur noch gedämpft.
    const s = brightness(foliage[0][i], foliage[1][i], foliage[2][i])
    const calm = s > 0.3 ? (0.3 + 0.35 * (1 - Math.exp(-(s - 0.3) / 0.35))) / s : 1
    for (let c = 0; c < 3; c++) {
      const sky = [0.028 + 0.042 * low, 0.066 + 0.055 * low, 0.125 + 0.065 * low][c] * deep
      const tree = [0.0042, 0.0085, 0.0135][c]
      const view = tree + (sky - tree) * open
      out[c][i] += (view - out[c][i]) * glass[i]
      const leaf = calm * (0.82 * foliage[c][i] + 0.18 * s) * [0.3, 0.32, 0.36][c]
      out[c][i] += (leaf - out[c][i]) * leaves[i]
    }
  }

  // Der Boden glänzt: Er spiegelt Wand und Fenster, je weiter vorn, desto weicher und schwächer. Die Geräte
  // stehen darin auf ihrem eigenen Spiegelbild.
  const flip = (plane, lineAt, most) => {
    const m = new Float32Array(SIZE)
    for (let y = FLOOR_AT; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const from = Math.round(2 * lineAt(x) - y)
        if (from >= LED_AT + 5 && from < y) m[y * N + x] = Math.min(most, plane[from * N + x])
      }
    }
    return m
  }
  const alongWall = (x) => (x < FRONT_END ? FLOOR_AT + (FRONT_END - x) * 0.37 : FLOOR_AT)
  const alongFeet = (x) => {
    const after = things.feet.findIndex(([at]) => at >= x)
    if (after < 1) return -N
    const [[x0, y0], [x1, y1]] = [things.feet[after - 1], things.feet[after]]
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
  }
  const behind = out.map((c, k) => c.map((v, i) => (thing[i] > 0 ? back[k][i] : v)))
  // Je weiter weg das Gespiegelte, desto weicher. Quer bleibt mehr stehen als längs, wie auf poliertem Stein.
  const blurs = (plane) => [[2, 6], [7, 26], [24, 60]].map(([across, down]) => soft(soft(plane, across, true, false), down, false, true))
  const walls = behind.map((c) => blurs(flip(c, alongWall, 0.6)))
  const solids = ahead.map((c) => blurs(flip(c.map((v, i) => v * thing[i]), alongFeet, 0.6)))
  const covers = blurs(flip(thing, alongFeet, 1))
  const shadow = soft(await maskOf(things.shadow), 11)
  const stone = brightnessOf(base)
  const smooth = softInside(stone, floor.whole, 9)
  for (let i = FLOOR_AT * N; i < SIZE; i++) {
    if (floor.whole[i] <= 0 || thing[i] >= 1) continue
    const x = i % N
    const y = Math.floor(i / N)
    const at = (levels, d) => {
      const t = clamp(d / 110, 0, 1.999)
      const k = Math.floor(t)
      return levels[k][i] * (1 - t + k) + levels[k + 1][i] * (t - k)
    }
    const d = y - alongWall(x)
    const near = Math.max(0, y - alongFeet(x))
    const cover = near < N ? at(covers, near) : 0
    const grit = clamp(stone[i] / (smooth[i] + 1e-4), 0.55, 1.6) * (1 + 0.16 * uneven[i])
    const share = (0.42 * Math.exp(-Math.max(0, d) / 230) + 0.1) * grit
    const free = floor.whole[i] * (1 - thing[i])
    for (let c = 0; c < 3; c++) {
      const seen = at(walls[c], d) * (1 - cover) + (near < N ? at(solids[c], near) : 0)
      const own = back[c][i] * (1 - 0.62 * shadow[i]) + share * seen
      out[c][i] += (own - back[c][i]) * free
    }
  }
  return out
}

/** Der Morgen: kühles, zartes Licht, erste Sonne auf dem Holz, Dunst vor dem Fenster. */
function morning(photo, parts, space) {
  const { name } = photo
  const { base, fore, lift, pads, thing, wall, edge, niche, floor } = parts
  const { frame, shine, glass, leaves, foliage } = space
  const mist = clouds(name === 'oberkoerper' ? 11 : 23, [[150, 60, 0.55], [70, 34, 0.3], [36, 18, 0.15]])
  const outside = treesOf(shine, glass)
  const sun = soft(lift, 2.2)
  const out = empty()
  const paler = (own, share) => {
    const grey = brightness(...own)
    return own.map((v) => v * share + grey * (1 - share))
  }
  for (let i = 0; i < SIZE; i++) {
    const y = Math.floor(i / N)
    const x = i % N
    const own = three((c) => base[c][i])
    let q
    if (wall.whole[i] + edge.whole[i] + niche.whole[i] + floor.whole[i] === 0) {
      // Decke und Leiste: Die Leiste brennt noch, schwächer als am Abend.
      const lamp = x > 560 ? Math.exp(-(((y - LED_AT) / 5) ** 2)) : 0
      q = paler(own, 0.72 + 0.2 * lamp).map((v, c) => v * ([0.9, 1, 1.14][c] * (1 - lamp) + lamp) * 0.86)
    } else {
      // Vom Fenster her ist es heller. Die Sonne kommt schon, aber schwächer.
      const near = 1.46 + 0.6 * ramp(900, 480, x) * ramp(250, 420, y)
      const shaft = (Math.exp(sun[i]) - 1) * 0.72
      const warm = ramp(345, 300, y)
      q = paler(own, floor.whole[i] > 0 ? 0.62 : 0.72).map((v, c) => v * ([0.82, 1.05, 1.3][c] * near + shaft * [1.06, 0.92, 0.7 - 0.12 * warm][c]))
    }
    if (thing[i] > 0) {
      const lit = three((c) => fore[c][i])
      const shaft = (Math.exp(sun[i]) - 1) * 0.72
      const mine =
        pads[i] > 0.5
          ? paler(lit, 0.8).map((v, c) => v * ([0.88, 0.985, 1.22][c] * 1.3 + shaft * [1.06, 0.9, 0.76][c]))
          : paler(lit, 0.62).map((v, c) => v * [0.74, 0.8, 0.92][c])
      q = q.map((v, c) => v + (mine[c] - v) * thing[i])
    }
    const soften = paler(own, 0.4).map((v, c) => Math.min(0.35, v * [0.7, 0.76, 0.86][c] + 0.004))
    q = q.map((v, c) => v + (soften[c] - v) * frame[i])
    if (glass[i] > 0) {
      const low = ramp(20, 690, y)
      // Unten liegt der Dunst dichter. Oben kühles Blau, zum Horizont hin Pfirsich.
      const thick = clamp(0.36 + 0.34 * low + 0.14 * mist[i])
      const sky = [0.31 + 0.62 * low, 0.35 + 0.255 * low, 0.44 + 0.02 * low]
      const tree = [0.085, 0.11, 0.12]
      const gap = outside[i] ** 0.8
      const view = three((c) => sky[c] * (thick + (1 - thick) * gap) + tree[c] * (1 - thick) * (1 - gap))
      q = q.map((v, c) => v + (view[c] - v) * glass[i])
    }
    if (leaves[i] > 0) {
      // Gegen das helle Fenster stehen die Blätter dunkel, nur ihre Kanten fangen etwas Licht.
      const s = brightness(foliage[0][i], foliage[1][i], foliage[2][i])
      const calm = s > 0.16 ? (0.16 + 0.3 * (1 - Math.exp(-(s - 0.16) / 0.3))) / s : 1
      const leaf = three((c) => calm * (foliage[c][i] * 0.6 + s * 0.4) * [0.56, 0.64, 0.74][c])
      q = q.map((v, c) => v + (leaf[c] - v) * leaves[i])
    }
    for (let c = 0; c < 3; c++) out[c][i] = q[c]
  }
  // Das helle Fenster streut etwas Licht in den Raum.
  return out.map((plane) => {
    const bright = plane.map((v, i) => v * glass[i])
    const near = soft(bright, 14)
    const wide = soft(bright, 70)
    return plane.map((v, i) => v + near[i] * 0.08 + wide[i] * 0.16)
  })
}

/** Schreibt ein Bild als WebP, mit etwas Korn gegen Streifen in dunklen Flächen. */
async function save(file, planes, { grain, quality, limit }) {
  const random = dice(41)
  const noise = soft(Float32Array.from({ length: SIZE }, () => random() + random() + random() - 1.5), 0.6)
  const raw = Buffer.alloc(SIZE * 3)
  for (let i = 0; i < SIZE; i++) {
    for (let c = 0; c < 3; c++) {
      raw[i * 3 + c] = clamp(Math.round((toScreen(film(planes[c][i])) + noise[i] * grain) * 255), 0, 255)
    }
  }
  const image = sharp(raw, { raw: { width: N, height: N, channels: 3 } })
  for (let q = quality; q >= 50; q -= 3) {
    const packed = await image.clone().webp({ quality: q, effort: 6, smartSubsample: true }).toBuffer()
    if (packed.length > limit && q > 52) continue
    writeFileSync(TO + file, packed)
    console.log(`${file}: ${(packed.length / 1000).toFixed(0)} kB, Güte ${q}`)
    break
  }
  if (option) await image.png().toFile(TO + file.replace('.webp', '.png'))
}

// ---------------------------------------------------------------- Die Maske für src/studio.ts

/**
 * Vier graue Bilder auf einem Blatt, 1280 × 992 Bildpunkte. Dieselben Maße stehen in src/studio.ts:
 *   links              Scheiben, 512 × 936, volle Größe
 *   Mitte oben         Olivenbaum, 448 × 512, volle Größe, ab Zeile 112 des Fotos
 *   rechts oben        wo die Sonnenflecken wandern dürfen, 314 × 240, ein Viertel, ab Zeile 294
 *   Mitte unten        wie viel heller die Sonne macht, 627 × 480, die Hälfte, ab Zeile 294
 */
const SHEET = { width: 1280, height: 992 }
/** So viel Licht entspricht Weiß auf dem Blatt (im Logarithmus). */
const MOST_SUN = 3.2

async function sheet(file, parts, space, panes) {
  const { lift, pads, metal, thing, wall, edge, niche, floor } = parts
  const raw = Buffer.alloc(SHEET.width * SHEET.height)
  const put = (values, [left, top], [width, height], [fromX, fromY], step) => {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0
        let n = 0
        for (let b = 0; b < step; b++) {
          for (let a = 0; a < step; a++) {
            const px = fromX + x * step + a
            const py = fromY + y * step + b
            if (px >= N || py >= N) continue
            sum += values[py * N + px]
            n++
          }
        }
        raw[(top + y) * SHEET.width + left + x] = Math.round(clamp(n ? sum / n : 0) * 255)
      }
    }
  }
  // An den Rändern der Geräte und an den Ecken der Wand bleiben die Flecken stehen, sonst liefe Licht
  // auf das Metall über.
  const roams = new Float32Array(SIZE)
  for (const part of [wall.whole, edge.whole, niche.whole, floor.whole].map((m) => m.map((v, i) => v * (1 - thing[i]))).concat([pads.map((v, i) => v * (1 - metal[i]))])) {
    const inner = soft(box(part, 6).map((v) => (v > 0.995 ? 1 : 0)), 2)
    for (let i = 0; i < SIZE; i++) roams[i] = Math.max(roams[i], inner[i])
  }
  put(panes.map((v, i) => v * (1 - thing[i])), [0, 0], [512, 936], [0, 0], 1)
  put(space.leaves, [512, 0], [448, 512], [0, 112], 1)
  put(roams, [960, 0], [314, 240], [0, 294], 4)
  // Direkt unter der Lichtleiste ist es immer hell, das ist keine Sonne.
  const sun = soft(lift, 0.8).map((v, i) => (v / MOST_SUN) * ramp(302, 338, Math.floor(i / N)))
  put(sun, [512, 512], [627, 480], [0, 294], 2)
  const image = sharp(raw, { raw: { width: SHEET.width, height: SHEET.height, channels: 1 } })
  const packed = await image.clone().webp({ quality: 74, effort: 6 }).toBuffer()
  writeFileSync(TO + file, packed)
  console.log(`${file}: ${(packed.length / 1000).toFixed(0)} kB`)
  if (option) await image.png().toFile(TO + file.replace('.webp', '.png'))
}

// ---------------------------------------------------------------- Ablauf

const photos = await Promise.all(['oberkoerper', 'unterkoerper'].map(load))
const { panes, trees } = await treeOf(photos)
for (const [k, photo] of photos.entries()) {
  const parts = await withoutSun(photo)
  const space = await roomOf(photo, parts, trees[k], panes)
  await save(`${photo.name}-morgen.webp`, morning(photo, parts, space), { grain: 0.012, quality: 86, limit: 195_000 })
  await save(`${photo.name}-nacht.webp`, await evening(photo, parts, space), { grain: 0.011, quality: 88, limit: 195_000 })
  await sheet(`${photo.name}-maske.webp`, parts, space, panes)
}
