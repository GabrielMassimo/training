// Die stehende Figur für die Statistik: lädt ihr Netz (src/body/koerper-stand.bin, gebaut von
// scripts/make-figure.mjs), ergänzt die gespiegelte Körperhälfte und gibt ihr einen lockeren Stand.
// Im Netz steht sie genau gerade und spiegelgleich. So wirkte sie wie eine Puppe. Hier verlagert sie
// das Gewicht auf ein Bein, Becken und Schultern neigen sich gegeneinander, der Kopf dreht sich etwas.

import { ease, type Vec } from './math.ts'
import type { Muscle } from '../muscles.ts'
import { MUSCLE_ORDER } from './muscles3d.ts'
import { openPacked } from './scene.ts'

interface Head {
  /** Punkte und Dreiecke einer Körperhälfte */
  points: number
  triangles: number
  lo: Vec
  span: number
  strokes: { count: number; width: number; press: number; both: boolean; taper: number }[]
}

/** Alles, was die Zeichenroutine braucht. Die Reihen gehören Punkt für Punkt zusammen. */
export interface Figure {
  count: number
  index: Uint32Array
  /** Ort (3) */
  place: Float32Array
  /** Senkrechte (3), frei (1) */
  normal: Int8Array
  /** Licht, Rinne (128 = glatt), Muskel, Nachbarmuskel, Abstand zum Rand in Viertelmillimetern, Teil (1 Haut, 2 Haare, 3 Hose), Kraft der Farbe, frei */
  marks: Uint8Array
  /** Gezeichnete Linien: je Punkt zwei Ecken aus Ort (3), Richtung der Linie (3), Senkrechte (3), Seite, Breite, Druck */
  strokes: Float32Array
  strokeIndex: Uint16Array
}

/** Zahlen je Ecke einer gezeichneten Linie */
export const STROKE_FLOATS = 12

/** Der Punkt, der gerade gestellt wird: Ort (3) und Senkrechte (3). Ein fester Platz spart Speicher und Zeit. */
const now = new Float64Array(6)
/** Dreht den Punkt um eine Achse durch (x, y, z), 0 = x-Achse, 1 = y-Achse, 2 = z-Achse, Winkel in Grad */
function swing(axis: 0 | 1 | 2, x: number, y: number, z: number, deg: number) {
  if (deg === 0) return
  const a = (deg * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  const u = (axis + 1) % 3
  const v = (axis + 2) % 3
  const at = [x, y, z]
  const p = now[u] - at[u]
  const q = now[v] - at[v]
  now[u] = at[u] + p * c - q * s
  now[v] = at[v] + p * s + q * c
  const m = now[3 + u]
  const n = now[3 + v]
  now[3 + u] = m * c - n * s
  now[3 + v] = m * s + n * c
}
/** Sanfter Übergang von 0 auf 1, während x von a nach b läuft. Einfacher als der aus math.ts, dafür schnell. */
const soft = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * Der lockere Stand: bringt den Punkt in `now` von der geraden Figur an seinen Platz. Alles sind
 * kleine, weich auslaufende Drehungen, damit nirgends eine Falte entsteht.
 * Das Gewicht liegt auf seinem rechten Bein (x < 0), das linke ist entlastet.
 */
function poise() {
  const x = now[0]
  const y = now[1]
  const left = x > 0
  // Arme: der eine etwas mehr gebeugt, der andere etwas weiter weg. Außerhalb dieser Schräge beginnt der Arm.
  const out = Math.abs(x) - 0.182 - Math.max(0, 1.4 - y) * 0.115
  if (out > -0.03 && y < 1.52) {
    const arm = soft(-0.03, 0.03, out) * (1 - soft(1.42, 1.5, y))
    const bend = 1 - soft(1.09, 1.19, y)
    swing(0, 0, 1.14, -0.027, (left ? -11 : -3) * arm * bend)
    swing(2, left ? 0.184 : -0.184, 1.432, 0, (left ? 1.2 : -2.2) * arm)
    swing(0, 0, 1.432, -0.018, (left ? -1.5 : 2.5) * arm)
  }
  // Das entlastete Bein steht einen halben Schritt vor und nach außen, das Knie leicht gebeugt.
  const leg = 1 - soft(0.72, 0.98, y)
  if (leg > 0) {
    const free = soft(-0.02, 0.03, x) * leg
    const knee = soft(0.1, 0.5, y) * (1 - soft(0.5, 0.95, y))
    swing(1, 0.112, 0, -0.028, 9 * free * (1 - soft(0.05, 0.6, y)))
    now[2] += free * (0.04 + knee * 0.022)
    now[0] += free * (0.022 + knee * 0.006)
    // Das Standbein steht unter dem Körper.
    now[0] += (1 - soft(-0.03, 0.02, x)) * leg * 0.012 * (1 - y)
  }
  // Becken und Schultern neigen sich gegeneinander, das Becken schiebt sich über das Standbein.
  swing(2, 0, 0.97, 0, -2.6 * soft(0.62, 0.98, y) * (1 - soft(1.05, 1.35, y)))
  now[0] -= 0.016 * soft(0.1, 0.95, y) * (1 - soft(1.02, 1.5, y))
  if (y > 1.08) {
    const chest = soft(1.08, 1.34, y)
    swing(2, 0, 1.2, 0, 1.7 * chest)
    swing(1, 0, 1.2, 0, -3 * chest)
  }
  // Der Kopf schaut ein wenig zur Seite.
  if (y > 1.5) {
    const head = soft(1.5, 1.6, y)
    swing(1, 0, 1.55, -0.01, 11 * head)
    swing(2, 0, 1.53, 0, -3.2 * head)
    swing(0, 0, 1.55, -0.01, 2.5 * head)
  }
}

const unfold = (a: number, b: number): Vec => {
  let u = (a / 255) * 2 - 1
  let v = (b / 255) * 2 - 1
  const z = 1 - Math.abs(u) - Math.abs(v)
  if (z < 0) {
    const w = u
    u = (1 - Math.abs(v)) * (w < 0 ? -1 : 1)
    v = (1 - Math.abs(w)) * (v < 0 ? -1 : 1)
  }
  const l = Math.hypot(u, v, z) || 1
  return [u / l, v / l, z / l]
}

/**
 * Wo die Farbe eines Muskels ausläuft: Ein Muskel ist in der Mitte am dicksten und wird zu den Sehnen hin
 * schmal. Endete die Farbe dort hart, sähe sie aus wie ein Kleidungsstück. Je Muskel eine oder mehrere
 * Strecken [von, bis] auf der Körperhöhe in Metern: Bei `von` ist keine Farbe mehr, bei `bis` alle.
 */
const FADES: Partial<Record<Muscle, [number, number][]>> = {
  biceps: [[1.09, 1.2]],
  triceps: [[1.09, 1.22]],
  forearms: [[0.905, 1.06], [1.21, 1.13]],
  traps: [[1.575, 1.5]],
  lats: [[1.06, 1.17]],
  glutes: [[1.02, 0.965]],
  abductors: [[1.0, 0.93]],
  quads: [[0.505, 0.62]],
  hamstrings: [[0.465, 0.62]],
  calves: [[0.15, 0.33], [0.505, 0.42]],
}
/** Wie kräftig die Farbe an diesem Punkt höchstens ist, 0 bis 1 */
function strength(muscle: number, part: number, [x, y]: Vec, ahead: number) {
  const name = MUSCLE_ORDER[muscle - 1]
  // Über Brustbein und Bauchnaht bleibt sie dünn, sonst flössen linke und rechte Seite zu einer Fläche zusammen.
  let s = name === 'chest' || name === 'abs' ? 0.5 + 0.5 * soft(0.001, 0.016, x) : 1
  for (const [none, full] of FADES[name] ?? []) s *= none < full ? soft(none, full, y) : 1 - soft(full, none, y)
  // Vorn auf der Hose läuft sie nach oben aus, sonst bliebe zwischen den Oberschenkeln ein scharfer Fleck frei.
  return part === 3 ? s * (1 - soft(0.79, 0.93, y) * soft(0.1, 0.6, ahead)) : s
}

/** Gerechnet wird in kleinen Stücken. Dazwischen kommt der Bildschirm zu Wort, sonst ruckelte der Wechsel zur Seite. */
const SLICE_MS = 8
const pause = () => new Promise((done) => setTimeout(done))

export async function loadFigure(url: string): Promise<Figure> {
  const { raw, head, take } = await openPacked<Head>(url)
  const n = head.points
  const total = head.strokes.reduce((sum, s) => sum + s.count, 0)
  const drawn = new Uint16Array(raw, take(total * 8), total * 4)
  const rows = new Uint8Array(raw, take(n * 13), n * 13)
  const corners = head.triangles * 3
  const steps = new Uint8Array(raw, take(corners * 3), corners * 3)

  const place = new Float32Array(n * 6)
  const normal = new Int8Array(n * 8)
  const marks = new Uint8Array(n * 16)
  const spot = [0, 0, 0]
  let [nu, nv, light, hollow, rim] = [0, 0, 0, 0, 0]
  const at = (v: number, a: number) => (v / 65535) * head.span + head.lo[a]
  let since = performance.now()
  for (let i = 0; i < n; i++) {
    if (i % 1024 === 0 && performance.now() - since > SLICE_MS) {
      await pause()
      since = performance.now()
    }
    for (let a = 0; a < 3; a++) spot[a] = (spot[a] + rows[a * 2 * n + i] + (rows[(a * 2 + 1) * n + i] << 8)) & 65535
    nu = (nu + rows[6 * n + i]) & 255
    nv = (nv + rows[7 * n + i]) & 255
    light = (light + rows[8 * n + i]) & 255
    hollow = (hollow + rows[9 * n + i]) & 255
    rim = (rim + rows[12 * n + i]) & 255
    const p: Vec = [at(spot[0], 0), at(spot[1], 1), at(spot[2], 2)]
    const v = unfold(nu, nv)
    // Punkte auf der Körperachse gehören beiden Hälften.
    if (Math.abs(p[0]) < 0.0001) p[0] = 0
    const muscle = rows[10 * n + i] & 31
    const part = rows[10 * n + i] >> 5
    const force = Math.round(strength(muscle, part, p, v[2]) * 255)
    for (const side of [0, 1]) {
      const o = i + side * n
      now[0] = side ? -p[0] : p[0]
      now[1] = p[1]
      now[2] = p[2]
      // Auf der Körperachse stehen beide Hälften gleich, sonst klaffte dort ein haarfeiner Spalt.
      now[3] = p[0] === 0 ? 0 : side ? -v[0] : v[0]
      now[4] = v[1]
      now[5] = v[2]
      poise()
      for (let a = 0; a < 3; a++) {
        place[o * 3 + a] = now[a]
        normal[o * 4 + a] = Math.round(now[3 + a] * 127)
      }
      marks[o * 8] = light
      marks[o * 8 + 1] = hollow
      marks[o * 8 + 2] = muscle
      marks[o * 8 + 3] = rows[11 * n + i]
      marks[o * 8 + 4] = rim
      marks[o * 8 + 5] = part
      marks[o * 8 + 6] = force
    }
  }
  await pause()
  const index = new Uint32Array(corners * 2)
  const last = [0, 0, 0]
  for (let i = 0; i < corners; i += 3) {
    for (let k = 0; k < 3; k++) {
      const code = steps[i + k] | (steps[corners + i + k] << 8) | (steps[corners * 2 + i + k] << 16)
      last[k] += code & 1 ? -((code + 1) >> 1) : code >> 1
    }
    // Gespiegelt laufen die Dreiecke andersherum.
    for (let k = 0; k < 3; k++) {
      index[i + k] = last[k]
      index[corners + i + k] = last[k === 0 ? 0 : 3 - k] + n
    }
  }

  // Die gezeichneten Linien werden zu schmalen Bändern. Wie breit sie sind, entscheidet sich beim Zeichnen.
  const bands: number[] = []
  const bandIndex: number[] = []
  let from = 0
  for (const s of head.strokes) {
    for (const mirrored of s.both ? [false, true] : [false]) {
      const points = Array.from({ length: s.count }, (_, k) => {
        const o = (from + k) * 4
        const p: Vec = [at(drawn[o], 0), at(drawn[o + 1], 1), at(drawn[o + 2], 2)]
        const v = unfold(drawn[o + 3] & 255, drawn[o + 3] >> 8)
        if (mirrored) {
          p[0] = -p[0]
          v[0] = -v[0]
        }
        now.set([...p, ...v])
        poise()
        return { p: [now[0], now[1], now[2]] as Vec, n: [now[3], now[4], now[5]] as Vec }
      })
      points.forEach(({ p, n: v }, k) => {
        const a = points[Math.max(0, k - 1)].p
        const b = points[Math.min(points.length - 1, k + 1)].p
        const t = k / (points.length - 1)
        const thin = Math.min(s.taper & 1 ? ease(-0.12, 0.35, t) : 1, s.taper & 2 ? 1 - ease(0.5, 1.1, t) : 1)
        for (const side of [-1, 1])
          bands.push(...p, b[0] - a[0], b[1] - a[1], b[2] - a[2], ...v, side, s.width * (0.45 + 0.55 * thin), s.press * (0.25 + 0.75 * thin))
        if (k > 0) {
          const o = bands.length / STROKE_FLOATS - 4
          bandIndex.push(o, o + 1, o + 2, o + 2, o + 1, o + 3)
        }
      })
    }
    from += s.count
  }
  return { count: n * 2, index, place, normal, marks, strokes: new Float32Array(bands), strokeIndex: new Uint16Array(bandIndex) }
}
