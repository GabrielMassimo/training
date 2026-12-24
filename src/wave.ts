/*
 * Die Welle beim Atmen: ein rundes Fenster mit einem Holzschnitt, gezeichnet nach der Art von Hokusai.
 * Beim Einatmen steigt die Welle bis zur oberen Marke, beim Ausatmen bricht sie und sinkt auf die
 * untere. Beim Halten schließt sich der Pinselring um das Fenster (Enso) und zeigt, wie lange noch.
 *
 * Gezeichnet wird mit Canvas 2D, ohne Zusatzbibliothek und ohne Bilddatei. Alles rechnet aus dem
 * Stand der Übung, nie von Bild zu Bild. Einzige Ausnahme: Bei „Bewegung reduzieren" wird beim Wechsel
 * das letzte Bild kurz übergeblendet. Maß im Bild: Mitte des Fensters = 0,0, Rand = 1, y zeigt nach
 * oben. Papier, Himmel, Berg und Pinselring werden nur einmal gemalt, wenn sich die Größe ändert.
 *
 * Das Bild kennt drei Tageszeiten: Morgens geht die Sonne im Lauf der Übung auf, und die Dämmerung wird zum
 * Tag. Tagsüber steht sie am Himmel, nachts steht dort der Vollmond.
 */
import type { Daytime } from './breathing'

export interface WaveState {
  /** Vergangene Zeit in Sekunden, für das leise Leben im Bild */
  seconds: number
  /** Platz in PHASES (src/breathing.ts), -1 = noch vor dem ersten Atemzug */
  phase: number
  /** Wie viel vom Abschnitt vorbei ist, 0 bis 1 */
  share: number
  /** Wie voll eingeatmet ist, 0 bis 1 */
  open: number
  /** Dauer des Abschnitts in Sekunden */
  length: number
  /** Wie viel von der ganzen Übung vorbei ist, 0 bis 1. So hoch steht morgens die Sonne. */
  done: number
  /**
   * Für „Bewegung reduzieren": Die Welle steht, hoch beim Einatmen und flach beim Ausatmen, und der
   * Ring zeigt bei jedem Abschnitt, wie lange noch.
   */
  still?: boolean
}

export interface Wave {
  draw: (state: WaveState) => void
  /** Zeichnet ab jetzt gröber, für langsame Geräte. false = gröber geht es nicht. */
  coarser: () => boolean
  /** Druckt beim nächsten Bild alles neu, falls das Gerät die Zeichenflächen im Hintergrund geleert hat. */
  refresh: () => void
}

type Point = [number, number]
type Line = Float64Array
type Pen = CanvasRenderingContext2D | Path2D

/** Die Farben stehen in src/walnut.css, nachts gelten dort andere. `dawn…` ist der Himmel vor Sonnenaufgang. */
const COLORS = {
  fiber: '--wn-print-fiber',
  grain: '--wn-print-grain',
  sky: '--wn-print-sky',
  skyTop: '--wn-print-sky-top',
  skyLow: '--wn-print-sky-low',
  sun: '--wn-print-sun',
  dawnSky: '--wn-print-dawn-sky',
  dawnTop: '--wn-print-dawn-top',
  dawnRed: '--wn-print-dawn-red',
  dawnLow: '--wn-print-dawn-low',
  dawnSun: '--wn-print-dawn-sun',
  dawnHill: '--wn-print-dawn-hill',
  hill: '--wn-print-hill',
  snow: '--wn-print-snow',
  mist: '--wn-print-mist',
  line: '--wn-print-line',
  deep: '--wn-print-deep',
  mid: '--wn-print-mid',
  light: '--wn-print-light',
  foam: '--wn-print-foam',
  ring: '--wn-print-ring',
  track: '--wn-print-track',
}

const TAU = Math.PI * 2
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** Zufall mit festem Anfang: Jede Welle sieht gleich aus. */
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** Hier steht die Sonne am Tag. Morgens kommt sie erst dort an. */
const SUN_X = 0.33, SUN_Y = 0.03
/** Platz und Größe des Vollmonds: in der hohlen Seite der Welle, knapp über dem Berg */
const MOON_X = 0.38, MOON_Y = 0.0, MOON = 0.25

/** Höhe des Wellenkamms nach dem Ausatmen und nach dem Einatmen */
const LOW = -0.6
const HIGH = 0.9
/** Darunter bleibt alles, wie es ist, wenn der Kamm auf seine Höhe gestellt wird. */
const FLOOR = -0.75


/* Die Haltungen der Welle. Je Linie neun Punkte:
 * O = Rücken und Kamm bis zur Spitze, E = Unterkante des Schaums bis zur Spitze,
 * I = die hohle Seite von der Spitze hinab ins Tal und nach rechts hinaus, G = Leitlinie links dahinter. */
interface Pose {
  O: number[]
  E: number[]
  I: number[]
  G: number[]
}
const CALM: Pose = {
  O: [-1.15,-0.62, -0.95,-0.61, -0.74,-0.605, -0.53,-0.6, -0.32,-0.6, -0.1,-0.605, 0.12,-0.61, 0.33,-0.62, 0.5,-0.635],
  E: [-1.15,-0.66, -0.95,-0.65, -0.74,-0.645, -0.53,-0.64, -0.32,-0.64, -0.1,-0.64, 0.12,-0.64, 0.33,-0.638, 0.5,-0.636],
  I: [0.5,-0.636, 0.56,-0.64, 0.62,-0.64, 0.68,-0.64, 0.75,-0.64, 0.83,-0.64, 0.92,-0.64, 1.02,-0.64, 1.15,-0.64],
  G: [-0.6,-0.66, -0.55,-0.7, -0.48,-0.75, -0.38,-0.8, -0.25,-0.85, -0.05,-0.9, 0.2,-0.95, 0.6,-1.0, 1.1,-1.02],
}
const FULL: Pose = {
  O: [-1.18,-0.22, -1.0,0.14, -0.8,0.46, -0.55,0.71, -0.26,0.86, 0.04,0.9, 0.32,0.83, 0.57,0.68, 0.73,0.46],
  E: [-1.18,-0.5, -0.92,-0.12, -0.7,0.1, -0.5,0.26, -0.3,0.39, -0.08,0.46, 0.14,0.45, 0.35,0.38, 0.56,0.23],
  I: [0.36,0.42, 0.12,0.3, -0.03,0.12, -0.1,-0.1, -0.08,-0.32, 0.05,-0.52, 0.3,-0.66, 0.68,-0.7, 1.18,-0.56],
  G: [-0.2,0.5, -0.5,0.36, -0.75,0.1, -0.88,-0.2, -0.86,-0.5, -0.7,-0.78, -0.4,-0.98, 0.05,-1.08, 0.7,-1.1],
}
/* Einatmen: Das Wasser hebt sich, wird steil und rollt sich ein. */
const IN: (Pose & { at: number })[] = [
  { at: 0, ...CALM },
  { at: 0.15,
    O: [-1.18,-0.6, -0.97,-0.56, -0.77,-0.49, -0.57,-0.42, -0.38,-0.38, -0.2,-0.385, -0.03,-0.44, 0.12,-0.51, 0.25,-0.57],
    E: [-1.18,-0.66, -0.95,-0.62, -0.75,-0.57, -0.56,-0.52, -0.38,-0.48, -0.22,-0.475, -0.06,-0.495, 0.1,-0.528, 0.25,-0.572],
    I: [0.25,-0.572, 0.22,-0.585, 0.23,-0.605, 0.3,-0.625, 0.4,-0.64, 0.54,-0.65, 0.72,-0.655, 0.92,-0.65, 1.18,-0.64],
    G: [-0.45,-0.5, -0.52,-0.55, -0.56,-0.61, -0.55,-0.68, -0.46,-0.77, -0.28,-0.86, 0.0,-0.94, 0.5,-1.0, 1.1,-1.03] },
  { at: 0.5,
    O: [-1.18,-0.5, -1.0,-0.34, -0.82,-0.15, -0.61,0.03, -0.39,0.13, -0.17,0.15, 0.04,0.09, 0.2,-0.02, 0.31,-0.16],
    E: [-1.18,-0.64, -0.95,-0.46, -0.75,-0.31, -0.56,-0.18, -0.37,-0.1, -0.19,-0.07, -0.02,-0.09, 0.11,-0.14, 0.23,-0.25],
    I: [0.13,-0.1, 0.01,-0.18, -0.06,-0.28, -0.07,-0.39, -0.01,-0.49, 0.12,-0.58, 0.34,-0.65, 0.7,-0.68, 1.18,-0.62],
    G: [-0.25,-0.05, -0.47,-0.12, -0.64,-0.26, -0.72,-0.42, -0.7,-0.6, -0.57,-0.78, -0.3,-0.94, 0.1,-1.03, 0.7,-1.06] },
  { at: 1, ...FULL },
]
/* Ausatmen: Die Spitze stürzt ins Tal, die hohle Seite schließt sich, der Schaum läuft nach rechts aus. */
const OUT: (Pose & { at: number })[] = [
  { at: 0, ...CALM },
  { at: 0.15,
    O: [-1.18,-0.54, -0.96,-0.47, -0.72,-0.415, -0.46,-0.385, -0.18,-0.375, 0.12,-0.405, 0.42,-0.475, 0.68,-0.55, 0.88,-0.615],
    E: [-1.18,-0.68, -0.94,-0.655, -0.7,-0.64, -0.46,-0.63, -0.2,-0.63, 0.08,-0.635, 0.36,-0.645, 0.62,-0.645, 0.88,-0.618],
    I: [0.88,-0.618, 0.8,-0.65, 0.8,-0.655, 0.83,-0.66, 0.88,-0.66, 0.94,-0.655, 1.01,-0.65, 1.09,-0.645, 1.18,-0.64],
    G: [-0.3,-0.62, -0.42,-0.66, -0.5,-0.7, -0.5,-0.76, -0.4,-0.83, -0.18,-0.9, 0.15,-0.96, 0.6,-1.01, 1.1,-1.03] },
  { at: 0.5,
    O: [-1.18,-0.42, -1.0,-0.22, -0.78,-0.03, -0.52,0.1, -0.24,0.15, 0.08,0.12, 0.38,-0.02, 0.63,-0.24, 0.8,-0.5],
    E: [-1.18,-0.62, -0.95,-0.5, -0.73,-0.41, -0.51,-0.35, -0.28,-0.33, -0.03,-0.35, 0.22,-0.42, 0.46,-0.51, 0.7,-0.61],
    I: [0.5,-0.5, 0.28,-0.43, 0.12,-0.43, 0.05,-0.48, 0.08,-0.56, 0.2,-0.62, 0.42,-0.67, 0.75,-0.69, 1.18,-0.63],
    G: [-0.1,-0.3, -0.4,-0.36, -0.62,-0.46, -0.7,-0.58, -0.66,-0.7, -0.52,-0.82, -0.26,-0.94, 0.12,-1.03, 0.7,-1.07] },
  { at: 0.85,
    O: [-1.18,-0.3, -1.0,0.03, -0.79,0.32, -0.54,0.54, -0.25,0.66, 0.07,0.67, 0.37,0.54, 0.6,0.29, 0.71,0.0],
    E: [-1.18,-0.54, -0.93,-0.24, -0.71,-0.05, -0.5,0.08, -0.29,0.17, -0.06,0.21, 0.17,0.17, 0.4,0.06, 0.58,-0.14],
    I: [0.42,0.08, 0.2,0.07, 0.05,-0.04, -0.03,-0.2, -0.01,-0.37, 0.1,-0.53, 0.33,-0.66, 0.7,-0.7, 1.18,-0.58],
    G: [-0.16,0.22, -0.46,0.12, -0.7,-0.07, -0.82,-0.3, -0.8,-0.55, -0.65,-0.8, -0.36,-0.97, 0.07,-1.07, 0.7,-1.1] },
  { at: 1, ...FULL },
]

const KEYS = ['O', 'E', 'I', 'G'] as const
/** Steigungen vorab, damit die Welle ohne Knick durch die Haltungen läuft */
function prepare(poses: (Pose & { at: number })[]) {
  const n = poses.length
  const flat = poses.map((p) => Float64Array.from(KEYS.flatMap((k) => p[k])))
  const at = poses.map((p) => p.at)
  const slope = flat.map(() => new Float64Array(flat[0].length))
  for (let c = 0; c < flat[0].length; c++) {
    const d: number[] = []
    for (let i = 0; i < n - 1; i++) d.push((flat[i + 1][c] - flat[i][c]) / (at[i + 1] - at[i]))
    for (let i = 0; i < n; i++) {
      if (i === 0) slope[i][c] = d[0]
      else if (i === n - 1) slope[i][c] = d[n - 2]
      else {
        const h0 = at[i] - at[i - 1], h1 = at[i + 1] - at[i]
        slope[i][c] = d[i - 1] * d[i] <= 0 ? 0 : ((h0 + h1) * 3) / ((2 * h1 + h0) / d[i - 1] + (h1 + 2 * h0) / d[i])
      }
    }
  }
  return { at, flat, slope }
}
function poseAt({ at, flat, slope }: ReturnType<typeof prepare>, o: number, out: Line) {
  let i = 0
  while (i < at.length - 2 && o > at[i + 1]) i++
  const h = at[i + 1] - at[i], t = clamp((o - at[i]) / h), t2 = t * t, t3 = t2 * t
  const a = 2 * t3 - 3 * t2 + 1, b = (t3 - 2 * t2 + t) * h, c = 3 * t2 - 2 * t3, d = (t3 - t2) * h
  for (let k = 0; k < out.length; k++) out[k] = a * flat[i][k] + b * slope[i][k] + c * flat[i + 1][k] + d * slope[i + 1][k]
}

const POINTS = 9
const STEPS = 40
/** Weiche Linie durch neun Punkte, dicht abgetastet */
function sample(src: ArrayLike<number>, from: number, out: Line) {
  for (let i = 0; i <= STEPS; i++) {
    const s = (i / STEPS) * (POINTS - 1), k = Math.min(POINTS - 2, Math.floor(s)), t = s - k
    const a = Math.max(0, k - 1), d = Math.min(POINTS - 1, k + 2), t2 = t * t, t3 = t2 * t
    const w0 = (-t3 + 2 * t2 - t) / 2, w1 = (3 * t3 - 5 * t2 + 2) / 2, w2 = (-3 * t3 + 4 * t2 + t) / 2, w3 = (t3 - t2) / 2
    for (let c = 0; c < 2; c++) {
      out[2 * i + c] = w0 * src[from + 2 * a + c] + w1 * src[from + 2 * k + c] + w2 * src[from + 2 * k + 2 + c] + w3 * src[from + 2 * d + c]
    }
  }
}
const look = (line: Line, u: number, o: Point) => {
  const s = clamp(u) * STEPS, k = Math.min(STEPS - 1, Math.floor(s)), t = s - k
  o[0] = mix(line[2 * k], line[2 * k + 2], t)
  o[1] = mix(line[2 * k + 1], line[2 * k + 3], t)
  return o
}

/** Festes Rauschen, 0 bis 1 */
const table = (() => { const r = random(77); return Float32Array.from({ length: 512 }, r) })()
const noise = (x: number, k = 0) => {
  const i = Math.floor(x), t = x - i, s = t * t * (3 - 2 * t)
  return mix(table[(i + k * 37) & 511], table[(i + 1 + k * 37) & 511], s)
}

/*
 * Krallen: Schaum, wie er im Holzschnitt über die hohle Welle greift. Der Baustein ist ein Haken:
 * ein Bogen hinaus, eine eingerollte Spitze und eine runde Bucht zurück zum nächsten Haken.
 */
const bez = (a: Point, b: Point, c: Point, d: Point, n: number, out: Point[], from = 0) => {
  for (let i = from; i <= n; i++) {
    const t = i / n, s = 1 - t
    const p = s * s * s, q = 3 * s * s * t, r = 3 * s * t * t, u = t * t * t
    out.push([p * a[0] + q * b[0] + r * c[0] + u * d[0], p * a[1] + q * b[1] + r * c[1] + u * d[1]])
  }
}
/** weicher Umriss durch Punkte (Mittelpunkt-Verfahren) */
function smooth(p: Pen, pts: Point[]) {
  const n = pts.length
  let [ax, ay] = pts[n - 1], [bx, by] = pts[0]
  p.moveTo((ax + bx) / 2, (ay + by) / 2)
  for (let i = 0; i < n; i++) {
    const [cx, cy] = pts[(i + 1) % n]
    p.quadraticCurveTo(bx, by, (bx + cx) / 2, (by + cy) / 2)
    bx = cx; by = cy
  }
  p.closePath()
}
const area = (pts: Point[]) => {
  let a = 0
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] - pts[i][0]) * (pts[j][1] + pts[i][1])
  return a
}
const wound = (pts: Point[]) => (area(pts) < 0 ? pts : [...pts].reverse())
/** Pinselstrich entlang einer Punktfolge, width(t) ist die halbe Breite */
function stroke(p: Pen, pts: Point[], width: (t: number) => number) {
  const l: Point[] = [], r: Point[] = [], n = pts.length - 1
  for (let i = 0; i <= n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)]
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1
    const w = width(i / n)
    l.push([pts[i][0] - (dy / d) * w, pts[i][1] + (dx / d) * w])
    r.push([pts[i][0] + (dy / d) * w, pts[i][1] - (dx / d) * w])
  }
  smooth(p, wound([...l, ...r.reverse()]))
}
/**
 * Ein Haken. Er steht auf der Strecke 0,0 bis 1,0, wächst nach +y und greift nach +x.
 * reach = wie weit, hook = wie tief sich die Spitze einrollt.
 */
function hook(r: () => number, { reach, tall, dip }: { reach: number; tall: number; dip: number }) {
  const j = (a: number) => (r() - 0.5) * a
  const tipX = 1.14 * reach + j(0.1), tipY = (0.34 - 0.16 * (dip - 1)) * tall + j(0.06)
  const top: Point = [0.86 * reach + j(0.06), 0.8 * tall + j(0.06)]
  const arch: Point[] = []
  bez([-0.02, -0.12], [-0.04, 0.42 * tall], [0.4 * reach, 0.92 * tall], top, 7, arch)
  bez(top, [tipX + 0.02, 0.74 * tall], [tipX + 0.13, tipY + 0.24], [tipX, tipY], 6, arch, 1)
  const inn: Point[] = []
  const elbow: Point = [0.72 * reach + j(0.04), 0.47 * tall]
  bez([tipX, tipY], [tipX - 0.03, tipY + 0.24], [elbow[0] + 0.16, elbow[1] + 0.1], elbow, 6, inn)
  bez(elbow, [elbow[0] - 0.2, elbow[1] - 0.14], [0.6, 0.0], [1.0, -0.06], 6, inn, 1)
  return { arch, inn }
}
const move = (pts: Point[], x: number, y: number, a: number, s: number, sy = s): Point[] => {
  const c = Math.cos(a), d = Math.sin(a)
  return pts.map(([px, py]) => [x + px * s * c - py * sy * d, y + px * s * d + py * sy * c])
}
/**
 * Eine Hand aus Haken. Der Ansatz liegt links von 0,0, die Haken fächern sich nach +x auf und
 * greifen nach −y. hooks = Zahl der Haken, ink = Strichstärke, size ist rund 1.
 */
function makeHand(seed: number, hooks: number, ink: number, back: number) {
  const r = random(seed * 7919)
  const hand = { pool: new Path2D(), shade: new Path2D(), white: new Path2D(), line: new Path2D() }
  // Der Handrücken: ein Bogen von oben nach unten, auf dem die Haken sitzen
  const R = 0.36 + 0.05 * hooks
  let a = Math.PI / 2 + 0.25 + (r() - 0.5) * 0.2
  const step = (0.95 * (0.55 + 0.45 * hooks)) / hooks
  const palm: Point[] = [[-0.75 * back, 0.34], [-0.9 * back, 0], [-0.75 * back, -0.3]]
  const root: Point[] = []
  const parts: { h: ReturnType<typeof hook>; p0: Point; dir: number; s: number }[] = []
  for (let i = 0; i < hooks; i++) {
    const k = (1 - 0.2 * Math.abs(i - (hooks - 1) * 0.4)) * (0.88 + r() * 0.24)
    const w = step * (0.92 + r() * 0.16)
    const p0: Point = [Math.cos(a) * R - 0.2, Math.sin(a) * R], p1: Point = [Math.cos(a - w) * R - 0.2, Math.sin(a - w) * R]
    const base = Math.hypot(p1[0] - p0[0], p1[1] - p0[1])
    const dir = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) + 0.22
    const h = hook(r, { reach: 1.05 + r() * 0.15, tall: 1.1 + r() * 0.35, dip: 0.9 + r() * 0.5 })
    const s = base * 1.12 * k
    parts.push({ h, p0, dir, s })
    root.push(p0)
    a -= w
    if (i === hooks - 1) root.push(p1)
  }
  if (back) smooth(hand.white, wound([...root, ...palm.reverse()]))
  // Hellblaue Mulde unter den Haken
  const pool: Point[] = [[-0.2, 0.36], [0.12, 0.42], [0.42, 0.12], [0.5, -0.28], [0.3, -0.62], [0.12, -0.5], [0.2, -0.2], [0.05, 0.08]]
  smooth(hand.pool, wound(pool.map(([x, y]): Point => [x + (r() - 0.5) * 0.12, y + (r() - 0.5) * 0.12])))
  for (const { h, p0, dir, s } of parts) {
    const arch = move(h.arch, p0[0], p0[1], dir, s, s * 1.05)
    const inn = move(h.inn, p0[0], p0[1], dir, s, s * 1.05)
    const foot = move([[0.95, -0.5], [0.0, -0.5]], p0[0], p0[1], dir, s)
    smooth(hand.white, wound([...arch, ...inn.slice(1), ...foot]))
    // Oben satt und nach beiden Enden schmal, wie mit dem Pinsel angesetzt
    stroke(hand.line, arch, (t) => ink * (0.18 + 0.95 * Math.sin(Math.PI * Math.pow(t, 0.8)) ** 0.9 + 0.25 * t))
    stroke(hand.line, inn, (t) => ink * (0.42 + 0.3 * Math.sin(Math.PI * t) - 0.3 * t))
    const bay = move([[0.98, 0.3], [0.86, 0.48], [0.68, 0.42], [0.6, 0.22], [0.72, 0.0], [0.98, -0.06], [1.12, 0.1]], p0[0], p0[1], dir, s)
    smooth(hand.shade, wound(bay))
  }
  return hand
}

/**
 * Der Schaum rollt: Alle Hände wandern den Kamm entlang zur Spitze, klappen dort um und verschwinden unter ihr, und
 * hinten wachsen neue nach. So bauscht sich die Welle auch dann weiter auf, wenn sie beim Halten oben steht.
 * ROLL = Weg je Sekunde (1 = der ganze Kamm).
 */
const ROLL = 0.105
/** Der Fächer an der Spitze, Platz für Platz von oben nach unten: [u, w, Drehung, Größe, ab wann er wächst] */
const FAN = [[0.5, 0.84, 0.14, 0, 0.5], [0.64, 0.86, 0.12, 0.17, 0.45], [0.76, 0.86, 0.1, 0.24, 0.4], [0.88, 0.9, 0, 0.28, 0.35], [0.98, 0.9, -0.45, 0.31, 0.3], [1, 0.4, -1.15, 0.3, 0.3], [0.93, 0.08, -1.75, 0.25, 0.3], [0.83, 0.04, -2.15, 0, 0.3]]
const FAN_HANDS = FAN.length - 1
/** Das Stück Kamm, auf dem die Hände im Schaum wandern: Anfang und Länge */
const INNER = 0.2, INNER_SPAN = 0.78
/** Rest einer Teilung, nie negativ */
const wrap = (v: number, by: number) => v - Math.floor(v / by) * by

/** Die Hände: u = Stelle am Kamm (0 links, 1 Spitze), w = 0 Unterkante bis 1 Rücken */
interface Hand {
  /** rim = hängt über die hohle Seite, front = Spitze, inner = im Schaum, late = rollt erst beim Brechen auf */
  kind: 'rim' | 'front' | 'inner' | 'late'
  /** Eigene Größe, unabhängig vom Platz. Bei front der Platz im Fächer. */
  own: number
  u: number
  w: number
  turn: number
  size: number
  from: number
  hooks: number
  seed: number
  sway: number
  fx: number
  fy: number
}
const HANDS: Hand[] = (() => {
  const r = random(5), list: Hand[] = [], a = new Float64Array(82), b = new Float64Array(82), p: Point = [0, 0], q: Point = [0, 0]
  sample(FULL.E, 0, a); sample(FULL.O, 0, b)
  const add = (kind: Hand['kind'], u: number, w: number, turn: number, size: number, hooks: number, from: number, own = 1) => {
    look(a, u, p); look(b, u, q)
    list.push({ kind, own, u, w, turn, size, from, hooks, seed: list.length + 1, sway: r() * TAU, fx: mix(p[0], q[0], w), fy: mix(p[1], q[1], w) })
  }
  // Unterkante: Finger hängen über die hohle Seite
  for (let i = 0; i < 12; i++) {
    const u = 0.13 + i * 0.07
    const w = 0.03 + r() * 0.05, turn = -1.25 - r() * 0.4, own = 0.88 + r() * 0.24
    add('rim', u, w, turn, mix(0.15, 0.215, i / 11) * own, 2 + (i % 3), 0.2 + 0.3 * (1 - u), own)
  }
  // Spitze: ein Fächer, der nach vorn und nach unten greift
  const fan = (at: number, hooks: number) => { const [u, w, turn, size, from] = FAN[at]; add('front', u, w, turn, size, hooks, from, at) }
  for (const [at, hooks] of [[6, 3], [5, 4], [4, 4], [3, 3], [2, 3], [1, 3]]) fan(at, hooks)
  // Dazwischen lose verteilt, mit Abstand auch über den Anfang hinweg, weil sie im Kreis nachwachsen
  for (let i = 0; i < 1500; i++) {
    const u = INNER + INNER_SPAN * r(), w = 0.16 + 0.68 * r(), own = 0.8 + 0.4 * r(), size = mix(0.12, 0.2, u) * own
    if (list.some((h) => { const d = Math.abs(h.u - u); return h.kind === 'inner' && Math.hypot(Math.min(d, INNER_SPAN - d) * 1.9, (h.w - w) * 0.5) < 0.082 * (h.own + own) })) continue
    add('inner', u, w, -0.85 - r() * 0.5, size, 2 + (r() * 2.2 | 0), 0.3 + 0.25 * w, own)
  }
  // Erst beim Brechen rollt auch der Rücken ein.
  for (let i = 0; i < 500; i++) {
    const u = 0.2 + 0.6 * r(), w = 0.3 + 0.6 * r(), size = 0.13 + 0.06 * r()
    look(a, u, p); look(b, u, q)
    const x = mix(p[0], q[0], w), y = mix(p[1], q[1], w)
    if (list.some((h) => Math.hypot(h.fx - x, h.fy - y) < 0.55 * (h.size + size))) continue
    add('late', u, w, -0.7 - r() * 0.5, size, 2 + (r() * 2 | 0), 0.3)
  }
  // Die eine, die hinten nachwächst
  fan(0, 3)
  // Was weiter oben sitzt, liegt über dem Unteren wie bei Dachziegeln.
  return list.sort((m, n) => Number(m.kind === 'inner' || m.kind === 'late') - Number(n.kind === 'inner' || n.kind === 'late') || m.w - n.w)
})()

/** Streifen: [Nr, Lage, halbe Breite, von, bis, Drift] zwischen hohler Kante (0) und Leitlinie (1) */
const BANDS = [
  [0, 0.045, 0.034, 0, 0.98, 0.02], [1, 0.155, 0.012, 0.1, 0.7, -0.02], [2, 0.235, 0.026, 0, 0.95, 0.06],
  [3, 0.36, 0.013, 0.28, 0.95, 0.03], [4, 0.43, 0.028, 0, 0.9, 0.02], [5, 0.56, 0.012, 0.05, 0.62, -0.02],
  [6, 0.62, 0.026, 0, 0.92, 0.05], [7, 0.745, 0.012, 0.3, 0.9, 0.03], [8, 0.8, 0.026, 0, 0.95, 0.06],
  [9, 0.93, 0.022, 0.05, 0.9, 0.04],
]
/** Die Spritzer wandern auf diesem Stück der hohlen Seite: Anfang und Länge */
const DOT_FROM = 0.2, DOT_WAY = 0.7
const DOTS = (() => {
  const r = random(41)
  return Array.from({ length: 120 }, () => {
    const u = 0.12 + 0.62 * r(), big = r()
    return { u: u + 0.12, v: 0.03 + 0.85 * r() ** 1.2, size: 0.0035 + 0.011 * big ** 4 + 0.003 * r(), a: r() * TAU, go: 0.075 + 0.05 * r() }
  })
})()

const FEW_DOTS = DOTS.filter((_, i) => i % 5 === 0)

/**
 * Dünung im Vordergrund: sieben Höhen von links nach rechts, leer und voll. Darunter liegen Zungen in
 * Reihen, stumpf auf der einen und spitz auf der anderen Seite.
 */
interface Tongue {
  x: number
  len: number
  deep: number
  fat: number
  tone: number
  k: number
}
const SWELLS: { calm: number[]; full: number[]; seed: number; push: number; rows: number[][]; tongues: Tongue[] }[] = [
  { calm: [-0.7, -0.71, -0.7, -0.715, -0.705, -0.7, -0.705], full: [-0.74, -0.55, -0.63, -0.82, -0.92, -0.88, -0.74], seed: 3, push: 0.09, tongues: [],
    rows: [[0.032, 0.012, 1, 0.1], [0.07, 0.015, 0, 0.33], [0.112, 0.014, 2, 0.05]] },
  { calm: [-0.83, -0.825, -0.84, -0.835, -0.83, -0.84, -0.83], full: [-0.96, -0.93, -0.96, -1.0, -0.95, -0.84, -0.68], seed: 8, push: 0.05, tongues: [],
    rows: [[0.034, 0.014, 0, 0.2], [0.078, 0.014, 2, 0.4], [0.122, 0.016, 0, 0.0]] },
]
for (const s of SWELLS) {
  const r = random(s.seed)
  s.rows.forEach(([deep, fat, tone, start]) => {
    let x = -1.35 + start
    while (x < 1.25) {
      const len = 0.42 + 0.26 * r()
      s.tongues.push({ x: x + len / 2, len, deep, fat: fat * (0.85 + 0.35 * r()), tone: r() < 0.25 ? 2 : tone, k: r() * TAU })
      x += len * (0.94 + 0.12 * r())
    }
  })
}

/** Risse im auslaufenden Schaum */
const TEARS = (() => {
  const r = random(19)
  const list: { u: number; w: number; len: number; fat: number; tone: number; k: number }[] = []
  for (const [w, first] of [[0.2, 0.2], [0.38, 0.12], [0.56, 0.24], [0.74, 0.16]]) {
    let u = first
    while (u < 0.92) {
      const len = 0.1 + 0.12 * r()
      list.push({ u: u + len / 2, w: w + 0.05 * (r() - 0.5), len, fat: 0.7 + 0.7 * r(), tone: list.length % 3 === 0 ? 1 : 0, k: r() * TAU })
      u += len + 0.02 + 0.08 * r()
    }
  }
  return list
})()

/** Hier setzt der Pinsel an: unten, ein wenig links. Er läuft im Uhrzeigersinn. */
const START = -Math.PI / 2 - 0.16
/** So weit läuft er: einmal herum und ein Stück über den Ansatz */
const ROUND = TAU + 0.24
const SPRAY = (() => {
  const r = random(23)
  return Array.from({ length: 34 }, () => {
    const a = -1.9 + 3.1 * r(), d = 0.2 + 0.2 * r() + 0.12 * r()
    return { x: Math.cos(a) * d, y: Math.sin(a) * d * 1.05, size: 0.004 + 0.013 * r() ** 2.5, a: r() * TAU, from: 0.4 + 0.29 * r(), gone: 0.25 + 0.3 * r(), push: r(), drop: 0.7 + 0.5 * r(), fly: 0.3 + 0.18 * r() }
  })
})()
const SPLASH = (() => {
  const r = random(61)
  return Array.from({ length: 30 }, () => ({ x: 0.4 + 0.45 * r(), go: 0.02 + 0.16 * r(), up: 0.12 + 0.42 * r() * r(), at: 0.36 + 0.14 * r(), long: 0.28 + 0.16 * r(), size: 0.005 + 0.012 * r() ** 2, a: r() * TAU }))
})()

/**
 * In Chrome und Edge zeichnet der Prozessor (das heißt willReadFrequently). Über die Grafikeinheit fallen dort beim
 * Sonnenaufgang alle Zeichenflächen aus, und der Himmel fehlt. Nur diese Browser kennen userAgentData, auf dem iPhone
 * bleibt es bei der Grafikeinheit.
 */
const PEN: CanvasRenderingContext2DSettings = { willReadFrequently: 'userAgentData' in navigator }

export function createWave(canvas: HTMLCanvasElement, daytime: Daytime): Wave | null {
  const night = daytime === 'night', dawn = daytime === 'dawn'
  const found = canvas.getContext('2d', PEN)
  if (!found) return null
  const c: CanvasRenderingContext2D = found
  const style = getComputedStyle(canvas)
  const C = Object.fromEntries(
    Object.entries(COLORS).map(([name, variable]) => [name, style.getPropertyValue(variable).trim() || '#808080']),
  ) as Record<keyof typeof COLORS, string>
  const poses = { in: prepare(IN), out: prepare(OUT) }
  const flat = new Float64Array(poses.in.flat[0].length)
  const lines = () => Object.fromEntries(KEYS.map((k) => [k, new Float64Array(2 * (STEPS + 1))])) as Record<(typeof KEYS)[number], Line>
  /** Jede Hand mit ihrer Form, dazu Größe und Lage im jetzigen Bild */
  const all = HANDS.map((h) => ({
    ...h,
    shape: makeHand(h.seed, h.hooks, h.kind === 'front' ? 0.026 : 0.031, h.kind === 'front' ? 1 : h.kind === 'rim' ? 0.55 : 0),
    u0: h.u, at: 0, now: 0, x: 0, y: 0, ca: 0, sa: 0,
  }))
  type Shown = (typeof all)[number]
  const big = { line: lines(), hands: all }
  /** Die kleinen Wellen davor kommen mit weniger Händen aus, dafür mit größeren und kräftiger gezeichneten. */
  const small = {
    line: lines(),
    hands: all.filter((h) => h.kind === 'front' || (h.kind === 'rim' ? h.seed % 2 : h.kind === 'inner' && h.seed % 4 === 0)).map((h) => ({
      ...h, own: h.kind === 'front' ? h.own : h.own * 1.55, shape: makeHand(h.seed, 2 + (h.seed % 2), 0.05, h.kind === 'front' ? 1 : h.kind === 'rim' ? 0.55 : 0),
    })),
  }
  /** Welche Welle gerade gezeichnet wird, und wo und wie groß sie im Fenster steht */
  let { line, hands } = big
  let ox = 0, oy = 0, os = 1
  /** So viel kräftiger sind die Striche der kleinen Wellen, damit sie im Bild gleich stark wirken */
  let bold = 1
  /** 1 = voll aufgelöst. Kommt ein Gerät nicht mit, zeichnet coarser() ab dem nächsten Bild gröber. */
  let rough = 1
  let W = 0, H = 0, K = 0, R = 0, cx = 0, cy = 0
  let print: (Record<'back' | 'grain' | 'ring' | 'track', HTMLCanvasElement> & { rise: Record<'day' | 'hill' | 'redHill', HTMLCanvasElement> | null }) | null = null
  /** Ende des letzten Haltens, damit der Ring danach verblassen kann */
  let held = -9
  /** Nur bei „Bewegung reduzieren": das letzte Bild vor dem Wechsel des Abschnitts */
  let before: HTMLCanvasElement | null = null, was = -1

  // Hat das Gerät die Zeichenfläche verworfen, sind auch die vorbereiteten Blätter leer. Dann alles neu drucken.
  const refresh = () => {
    W = 0
  }
  canvas.addEventListener('contextrestored', refresh)

  function layout() {
    const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height
    const k = Math.min(2, window.devicePixelRatio || 1) * rough
    if (!w || !h || (w === W && h === H && k === K)) return
    W = w; H = h; K = k
    before = null
    canvas.width = Math.round(w * k); canvas.height = Math.round(h * k)
    const outer = Math.min(w / 2 - 6, (h * 0.94) / 2)
    R = outer / 1.115
    cx = w / 2
    cy = h - outer - 2
    const ring = makeRing()
    // Die blasse Spur ist derselbe Strich in der Farbe des Papiers, nur dunkler.
    const [track, g] = sheet(ring.width, ring.height)
    print = { back: makeBack(), grain: makeGrain(), ring, track, rise: dawn ? { day: makeSky(C.sky, C.skyTop, C.dawnLow), hill: makeHill(C.hill), redHill: makeHill(C.dawnHill) } : null }
    g.drawImage(ring, 0, 0)
    g.globalCompositeOperation = 'source-in'
    g.fillStyle = C.track; g.fillRect(0, 0, track.width, track.height)
  }
  const unit = (g: CanvasRenderingContext2D) => g.setTransform(K * R * os, 0, 0, -K * R * os, K * (cx + ox * R), K * (cy - oy * R))
  const sheet = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const s = document.createElement('canvas')
    s.width = Math.ceil(w)
    s.height = Math.ceil(h)
    const g = s.getContext('2d', PEN)
    if (!g) throw new Error('Keine Zeichenfläche')
    return [s, g]
  }

  /** Ein Blatt in der Größe der Leinwand, auf dem nur im Fenster gemalt wird */
  function pane(): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const [s, g] = sheet(canvas.width, canvas.height)
    unit(g)
    g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.clip()
    return [s, g]
  }

  /** Der Hintergrund, einmal gedruckt. Morgens ist es nur der Himmel, weil sich die Sonne davor bewegt. */
  function makeBack() {
    if (dawn) return makeDawn()
    const s = makeSky(C.sky, C.skyTop, C.skyLow), g = s.getContext('2d')
    if (!g) return s
    if (night) { drawStars(g); drawMoon(g) } else drawSun(g, SUN_X, SUN_Y, C.sun)
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.drawImage(makeHill(C.hill), 0, 0)
    return s
  }

  function makeSky(sky: string, top: string, low: string) {
    const [s, g] = pane()
    g.fillStyle = sky; g.fillRect(-1.1, -1.1, 2.2, 2.2)
    fade(g, 1.0, 0.1, top, 0.95)
    fade(g, -0.62, -0.1, low, 0.9)
    if (night) {
      drawMist(g, -1.2, -0.4, 0.31, 0.034, 0.45)
      drawMist(g, -0.72, -0.08, 0.262, 0.026, 0.45)
    } else if (dawn) drawStreaks(g, () => C.foam, C.dawnLow)
    else drawClouds(g)
    return s
  }

  /** Der Himmel, wenn die Sonne kommt: Pflaume, Rot, Orange, Gold, davor Wolkenstreifen, die von unten leuchten */
  function makeDawn() {
    const [s, g] = pane()
    g.fillStyle = C.dawnSky; g.fillRect(-1.1, -1.1, 2.2, 2.2)
    fade(g, 0.42, -0.3, C.dawnRed, 0.92)
    fade(g, 0.42, 1.1, C.dawnRed, 0.92)
    fade(g, 1.05, 0.2, C.dawnTop, 1)
    fade(g, -0.62, 0.02, C.dawnLow, 1)
    drawStreaks(g, (y) => blend(C.dawnRed, C.dawnTop, ease(0, 0.6, y) * 0.75), C.dawnLow)
    return s
  }

  /** Wolkenstreifen am Morgen, von unten beleuchtet. In beiden Himmeln liegen sie gleich, so färben sie sich nur um. */
  function drawStreaks(g: CanvasRenderingContext2D, color: (y: number) => string, lit: string) {
    for (const [x0, x1, y, wide] of [[-1.1, -0.18, 0.47, 0.05], [-0.7, 0.2, 0.41, 0.034], [0.1, 0.98, 0.62, 0.044], [0.44, 1.05, 0.565, 0.03], [-1.1, -0.42, 0.12, 0.036], [-0.86, -0.12, 0.07, 0.024], [0.52, 1.1, 0.2, 0.03]]) {
      drawMist(g, x0, x1, y, wide, 0.9, color(y))
      drawMist(g, x0 + 0.05, x1 - 0.07, y - wide * 0.42, wide * 0.42, 0.95, lit)
    }
  }

  /** Ein Verlauf wie von Hand gewischt (Bokashi): bei y0 kräftig, bis y1 ausgelaufen */
  function fade(g: CanvasRenderingContext2D, y0: number, y1: number, color: string, a: number) {
    const q = g.createLinearGradient(0, y0, 0, y1)
    for (let i = 0; i <= 6; i++) q.addColorStop(i / 6, alpha(color, a * (1 - i / 6) ** 1.6))
    g.fillStyle = q; g.fillRect(-1.1, Math.min(y0, y1), 2.2, Math.abs(y1 - y0))
  }

  /** Wolken am Tag: flache Bänke mit runden Enden, wie sie im Holzschnitt über den Himmel ziehen */
  function drawClouds(g: CanvasRenderingContext2D) {
    g.lineCap = 'round'
    for (const [x, y, size] of [[-0.42, 0.4, 1], [0.5, 0.63, 0.75]]) {
      const bars = [[-0.6, -0.12, -0.042], [-0.4, 0.22, 0], [-0.16, 0.46, 0.042], [-0.02, 0.24, 0.084]]
      for (const [grow, color] of [[0.008, C.light], [0, blend(C.foam, C.sky, 0.45)]] as const) {
        g.strokeStyle = color
        g.lineWidth = 0.044 * size
        g.beginPath()
        for (const [x0, x1, dy] of bars) { g.moveTo(x + x0 * size, y + dy * size - grow); g.lineTo(x + x1 * size, y + dy * size - grow) }
        g.stroke()
      }
    }
  }

  function drawSun(g: CanvasRenderingContext2D, x: number, y: number, color: string) {
    const disc = g.createLinearGradient(0, y + 0.17, 0, y - 0.17)
    disc.addColorStop(0, color); disc.addColorStop(0.55, color); disc.addColorStop(1, alpha(color, 0.62))
    g.fillStyle = disc; g.beginPath(); g.arc(x, y, 0.165, 0, TAU); g.fill()
  }

  /** Ein weicher Schein um Sonne oder Mond */
  function drawGlow(g: CanvasRenderingContext2D, x: number, y: number, from: number, to: number, color: string, a: number) {
    const q = g.createRadialGradient(x, y, from, x, y, to)
    for (let i = 0; i <= 6; i++) q.addColorStop(i / 6, alpha(color, a * (1 - i / 6) ** 2))
    g.fillStyle = q; g.fillRect(-1.1, -1.1, 2.2, 2.2)
  }

  /** Der Vollmond: groß, hell und mit seinen dunklen Flecken */
  function drawMoon(g: CanvasRenderingContext2D) {
    drawGlow(g, MOON_X, MOON_Y, MOON * 0.9, 1.05, C.sun, 0.42)
    g.save()
    g.beginPath(); g.arc(MOON_X, MOON_Y, MOON, 0, TAU); g.fillStyle = C.sun; g.fill(); g.clip()
    // Die Flecken hängen zusammen und sind an den Rändern weich, wie beim echten Mond.
    for (const [more, a] of [[1.22, 0.1], [1, 0.13], [0.74, 0.1]]) {
      g.fillStyle = alpha(C.skyLow, a)
      g.beginPath()
      for (const [x, y, w, h, turn] of [[-0.36, 0.34, 0.36, 0.27, 0.5], [0.02, 0.4, 0.24, 0.17, -0.1], [0.3, 0.26, 0.23, 0.17, -0.7], [0.5, 0.02, 0.13, 0.2, 0.2], [-0.62, -0.02, 0.24, 0.36, 0.15], [-0.34, -0.3, 0.27, 0.2, -0.3], [-0.12, 0.12, 0.2, 0.13, 0.3]]) {
        const cx = MOON_X + x * MOON, cy = MOON_Y + y * MOON
        g.moveTo(cx + w * more * MOON * Math.cos(turn), cy + w * more * MOON * Math.sin(turn))
        g.ellipse(cx, cy, w * more * MOON, h * more * MOON, turn, 0, TAU)
      }
      g.fill()
    }
    g.restore()
  }

  function drawStars(g: CanvasRenderingContext2D) {
    const r = random(77)
    for (let i = 0; i < 70; i++) {
      const x = 2 * r() - 1, y = -0.25 + 1.2 * r(), size = 0.0035 + 0.008 * r() ** 4
      g.fillStyle = alpha(C.sun, 0.35 + 0.6 * r())
      // Nahe am Mond überstrahlt er sie.
      if (Math.hypot(x - MOON_X, y - MOON_Y) < MOON * 1.7) continue
      g.beginPath(); g.arc(x, y, size, 0, TAU); g.fill()
    }
  }

  /** Berg und Dunst, sie liegen vor Sonne und Mond */
  function makeHill(color: string) {
    const [s, g] = pane()
    drawHill(g, color)
    drawMist(g, 0.26, 1.02, -0.53, 0.03, 0.9)
    return s
  }

  /** Dunst: eine lange, rund auslaufende Bank, wie sie im Holzschnitt die Ferne trennt */
  function drawMist(g: CanvasRenderingContext2D, x0: number, x1: number, y: number, wide: number, a: number, color = C.mist) {
    g.fillStyle = alpha(color, a)
    g.beginPath()
    stroke(g, Array.from({ length: 11 }, (_, i): Point => [mix(x0, x1, i / 10), y + 0.004 * Math.sin(i)]), (t) => (wide / 2) * Math.pow(Math.sin(Math.PI * clamp(t, 0.02, 0.98)), 0.55))
    g.fill()
  }

  /** Der ferne Berg: hohle Flanken, Schnee, der in Fingern ausläuft */
  function drawHill(g: CanvasRenderingContext2D, color: string) {
    const px = 0.62, top = -0.235, foot = -0.68
    const flank = (d: number) => top + (foot - top) * (1 - Math.exp(-Math.max(0, Math.abs(d) - 0.035) * 3.1)) * 1.12
    const edge: Point[] = []
    for (let i = 0; i <= 44; i++) {
      const x = -0.12 + (i / 44) * 1.35
      edge.push([x, flank(x - px) + 0.006 * (noise(x * 22, 7) - 0.5)])
    }
    g.fillStyle = color
    g.beginPath(); g.moveTo(-0.12, -0.9); edge.forEach(([x, y]) => g.lineTo(x, y)); g.lineTo(1.23, -0.9); g.closePath(); g.fill()
    // Schnee
    const l = edge.filter(([x]) => x > px - 0.2 && x < px + 0.17), low: Point[] = []
    const r = random(12), n = 9
    for (let i = 0; i <= n * 2; i++) {
      const t = i / (n * 2), x = mix(l[l.length - 1][0], l[0][0], t)
      const y = flank(x - px)
      const deep = Math.sin(Math.PI * t) * 0.14
      low.push([x, y - (i % 2 ? deep * (0.75 + r() * 0.6) : deep * (0.25 + r() * 0.25)) - 0.004])
    }
    g.fillStyle = C.snow
    g.beginPath(); l.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    for (let i = 0; i < low.length - 1; i++) g.quadraticCurveTo(low[i][0], low[i][1], (low[i][0] + low[i + 1][0]) / 2, (low[i][1] + low[i + 1][1]) / 2)
    g.closePath(); g.fill()
    g.fillStyle = C.line
    g.beginPath(); stroke(g, edge, (t) => 0.0028 + 0.003 * noise(t * 14, 3)); g.fill()
  }

  /** Papier: Fasern, Maserung des Druckstocks und kleine Lücken in der Farbe */
  function makeGrain() {
    const n = Math.ceil(2 * R * K), [s, g] = sheet(n, n)
    const r = random(9)
    g.setTransform(n / 2, 0, 0, n / 2, n / 2, n / 2)
    g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.clip()
    const px = 2 / n
    g.lineWidth = px * 1.1
    for (let i = 0; i < 90; i++) {
      const y0 = -1.05 + (i / 90) * 2.1 + (r() - 0.5) * 0.02
      g.strokeStyle = night ? alpha(C.fiber, 0.012 + r() * 0.03) : alpha(C.grain, 0.02 + r() * 0.055)
      g.beginPath()
      for (let x = -1.05; x <= 1.05; x += 0.05) {
        const d = Math.hypot((x - 0.25) * 0.5, y0 + 0.1)
        g.lineTo(x, y0 + 0.05 * Math.sin(x * 2.1 + y0 * 3) * Math.exp(-d * d * 3) + 0.012 * noise(x * 3 + i * 0.13, 3))
      }
      g.stroke()
    }
    for (let i = 0; i < 5200; i++) {
      const x = r() * 2 - 1, y = r() * 2 - 1
      const light = r() < 0.55
      g.fillStyle = alpha(light ? C.fiber : C.grain, r() * (night ? (light ? 0.07 : 0.2) : light ? 0.3 : 0.12))
      const a = px * (0.6 + r() * 1.1)
      g.fillRect(x, y, a * (1 + r() * 2.5), a)
    }
    return s
  }

  /** Der Sonnenaufgang: Die Sonne steigt hinter dem Meer hervor, und die Dämmerung wird zum Tag. */
  function drawRise(done: number) {
    if (!print?.rise) return
    c.globalAlpha = 0.85 * ease(0.45, 1, done)
    c.drawImage(print.rise.day, 0, 0)
    c.globalAlpha = 1
    c.save()
    unit(c)
    c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.clip()
    const [x, y, color] = sunAt(done)
    drawGlow(c, x, y, 0.1, 0.8, C.dawnLow, 0.75 * (1 - ease(0.5, 1, done)))
    drawSun(c, x, y, color)
    c.restore()
    // Der Berg glüht im ersten Licht und wird mit dem Tag blau.
    c.drawImage(print.rise.redHill, 0, 0)
    c.globalAlpha = ease(0.35, 0.95, done)
    c.drawImage(print.rise.hill, 0, 0)
    c.globalAlpha = 1
  }
  const sunAt = (done: number): [number, number, string] => [
    mix(0.16, SUN_X, done),
    mix(-0.6, SUN_Y, 1 - (1 - done) ** 1.5),
    blend(C.dawnSun, C.sun, ease(0.2, 1, done)),
  ]

  /** Das Licht von Sonne oder Mond auf dem Wasser, zu sehen, solange die Welle flach ist */
  function drawPath({ seconds, done }: WaveState, open: number) {
    const a = (1 - ease(0.02, 0.3, open)) * (night ? 0.75 : dawn ? 0.8 * (1 - ease(0.55, 1, done)) : 0)
    if (a < 0.01) return
    const [x, , color] = dawn ? sunAt(done) : [MOON_X, 0, C.sun]
    c.globalAlpha = a
    c.fillStyle = color
    c.beginPath()
    for (let i = 0; i < 11; i++) {
      const y = -0.66 - 0.031 * i, len = (0.1 + 0.017 * i) * (0.75 + 0.25 * Math.sin(seconds * 1.1 + i * 2.3))
      const mid = x + 0.03 * Math.sin(seconds * 0.7 + i * 1.9)
      stroke(c, Array.from({ length: 7 }, (_, k): Point => [mid + (k / 6 - 0.5) * 2 * len, y + 0.004 * Math.sin(k + i + seconds * 0.8)]), (t) => (0.007 + 0.0006 * i) * Math.sin(Math.PI * clamp(t, 0.02, 0.98)))
    }
    c.fill()
    c.globalAlpha = 1
  }

  const p: Point = [0, 0], q: Point = [0, 0], p2: Point = [0, 0], q2: Point = [0, 0]
  const along = (l: Line, from = 0, to = STEPS) => {
    const d = from < to ? 1 : -1
    for (let i = from; i !== to + d; i += d) c.lineTo(l[2 * i], l[2 * i + 1])
  }
  const pts = (l: Line) => { const o: Point[] = []; for (let i = 0; i <= STEPS; i++) o.push([l[2 * i], l[2 * i + 1]]); return o }

  let high = 0, low = 0, clock = 0
  /** Höhe der Spitze, wie sie ohne das Wogen läge. Daran hängt die Gischt, sonst rückte sie beim Wechsel zum Halten. */
  let free = 0
  /**
   * Was sich auch dann bewegt, wenn die Welle steht: Sie soll leben, ohne zu steigen oder zu sinken, sonst
   * sähe das Halten nach Ein- oder Ausatmen aus. `high` = wie sehr sie steht (oben), `low` = wie sehr sie
   * liegt (unten). Beides läuft weich an und aus, damit beim Wechsel nichts springt.
   */
  function live({ phase, share, seconds, still }: WaveState, open: number) {
    clock = seconds
    high = still ? 0 : phase === 0 ? ease(0.75, 1, open) : phase === 1 ? 1 : phase === 2 ? 1 - ease(0, 0.3, share) : 0
    low = still ? 0 : phase === 0 ? 1 - ease(0, 0.3, open) : phase === 1 ? 0 : phase === 2 ? ease(0.7, 1, share) : 1
  }
  /** Lässt eine Linie sacht wogen. Beide Enden bleiben, wo sie sind. `way` = wie dicht und in welche Richtung */
  function ripple(l: Line, much: number, way: number) {
    let px = l[0], py = l[1]
    for (let i = 1; i < STEPS; i++) {
      const u = i / STEPS, x = l[2 * i], y = l[2 * i + 1]
      const dx = l[2 * i + 2] - px, dy = l[2 * i + 3] - py, d = Math.hypot(dx, dy) || 1
      const go = high * much * Math.sin(Math.PI * u) * (Math.sin(clock * 1.5 - u * way) + 0.5 * Math.sin(clock * 0.9 - u * 1.9 * way + 2))
      l[2 * i] = x - (dy / d) * go
      l[2 * i + 1] = y + (dx / d) * go
      px = x; py = y
    }
  }

  /** Rechnet die vier Linien für einen Stand aus. Der Kamm liegt immer genau dort, wo der Atem steht. */
  function shape(open: number, falling: boolean) {
    poseAt(falling ? poses.out : poses.in, open, flat)
    let top = -9
    KEYS.forEach((k, i) => sample(flat, i * POINTS * 2, line[k]))
    for (let i = 0; i <= STEPS; i++) top = Math.max(top, line.O[2 * i + 1])
    free = (line.O[2 * STEPS + 1] - FLOOR) * (mix(LOW, HIGH, open) - FLOOR) / (top - FLOOR) + FLOOR
    top = -9
    if (high > 0) {
      for (const k of KEYS) {
        // Alles wogt zur Spitze hin. Die hohle Seite ist von dort abwärts gezeichnet, die anderen Linien hinauf.
        const hollow = k === 'I' || k === 'G'
        ripple(line[k], hollow ? 0.012 : k === 'O' ? 0.024 : 0.016, hollow ? -9 : 9)
      }
    }
    for (let i = 0; i <= STEPS; i++) top = Math.max(top, line.O[2 * i + 1])
    const scale = (mix(LOW, HIGH, open) - FLOOR) / (top - FLOOR)
    for (const k of KEYS) {
      const l = line[k]
      for (let i = 1; i < l.length; i += 2) if (l[i] > FLOOR) l[i] = (l[i] - FLOOR) * scale + FLOOR
    }
  }
  shape(1, false)
  const tip = [line.O[2 * STEPS], line.O[2 * STEPS + 1]]

  function draw(given: WaveState) {
    // Bei „Bewegung reduzieren" steht auch alles still, was sonst leise treibt.
    const state = given.still ? { ...given, seconds: 0 } : given
    layout()
    if (!print) return
    const { back, grain } = print
    const { phase, share, still } = state
    // Bewegung reduzieren: Das alte Bild blendet aus, statt in einem Schlag zu wechseln.
    if (still && phase !== was) {
      const [s, g] = sheet(canvas.width, canvas.height)
      g.drawImage(canvas, 0, 0)
      before = s
    }
    was = phase
    const open = phase < 0 ? 0 : still ? Number(phase < 2) : state.open
    const falling = !still && (phase === 2 || phase === 3)
    live(state, open)
    shape(open, falling)

    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, canvas.width, canvas.height)
    c.drawImage(back, 0, 0)
    drawRise(state.done)
    c.save()
    unit(c)
    c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.clip()
    drawHollow(state, open)
    drawSpray(state, open)
    drawFoam(state, open, falling)
    drawRollers(state)
    drawSea(state, open, falling)
    drawPath(state, open)
    c.restore()
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.drawImage(grain, K * (cx - R), K * (cy - R))
    drawRing(state)
    // Was über den Rand greift, liegt vor dem Ring.
    c.save()
    unit(c)
    c.beginPath(); c.arc(0, 0, 0.985, -0.12, 2.0); c.lineTo(-0.6, 1.3); c.lineTo(1.3, 1.3); c.lineTo(1.3, -0.12); c.closePath(); c.clip()
    const over = (h: Shown) => Math.hypot(h.x, h.y) + h.now * 1.1 > 0.97 && h.y > 0.05
    outline(over)
    drawHands(over)
    c.restore()
    c.save()
    unit(c)
    c.beginPath(); c.arc(0, 0, 0.99, 0, TAU); c.rect(-1.4, -1.4, 2.8, 2.8); c.clip('evenodd')
    drawSpray(state, open)
    c.restore()
    drawMarks(state)
    if (still && before && share * state.length < 0.6) {
      c.setTransform(1, 0, 0, 1, 0, 0)
      const k = ease(0, 0.6, share * state.length)
      c.fillStyle = C.line
      c.globalCompositeOperation = 'destination-in'; c.globalAlpha = k
      c.fillRect(0, 0, canvas.width, canvas.height)
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = 1 - k
      c.drawImage(before, 0, 0)
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1
    }
  }

  /**
   * Die Marken: zwei Pinselstriche neben dem Fenster, auf der Höhe, bis zu der die Welle steigt und auf die
   * sie sinkt. Das Ziel des Abschnitts tritt hervor, eine feine Linie führt durchs Bild hinüber.
   */
  function drawMarks({ phase, share }: WaveState) {
    const near = ease(0, 0.14, share) * (1 - ease(0.93, 1, share))
    c.save(); unit(c)
    for (const [y, mine] of [[HIGH, 0], [LOW, 2]]) {
      const on = phase === mine ? near : 0
      const x = Math.sqrt(1.115 ** 2 - y * y) + 0.012, len = Math.min(0.13 + 0.03 * on, W / 2 / R - x - 0.01)
      c.fillStyle = C.ring
      c.globalAlpha = 0.34 + 0.66 * on
      c.beginPath()
      for (const side of [-1, 1]) stroke(c, [0, 0.25, 0.5, 0.75, 1].map((t): Point => [side * (x + len * t), y + 0.004 * Math.sin(t * 5)]), (t) => 0.0115 * Math.pow(1 - t, 0.4) * (0.75 + 0.25 * noise(t * 6, 5)))
      c.fill()
      if (on > 0.01) {
        const half = Math.sqrt(0.985 ** 2 - y * y)
        c.globalAlpha = (mine || night ? 0.7 : 1) * on
        c.fillStyle = mine || night ? C.foam : C.line
        c.beginPath()
        stroke(c, Array.from({ length: 13 }, (_, i): Point => [-half + (i / 12) * 2 * half, y]), (t) => 0.0036 * (0.6 + 0.6 * noise(t * 9, 6)))
        c.fill()
      }
    }
    c.restore()
  }

  /** Der Pinselring: zwei Hände voll Borsten, jede mit eigenem Anfang, eigenen Lücken und eigenem Ende */
  function makeRing() {
    const n = Math.ceil(2.3 * R * K), [s, g] = sheet(n, n)
    const r = random(31), hairs = 64
    g.setTransform(K * R, 0, 0, -K * R, n / 2, n / 2)
    g.strokeStyle = C.ring; g.lineCap = 'butt'
    for (let i = 0; i < hairs; i++) {
      const v = (i / (hairs - 1)) * 2 - 1, edge = Math.abs(v)
      const from = 0.02 + 0.09 * r() * (0.3 + edge), to = ROUND - 0.3 * r() * (0.35 + edge)
      const N = 230
      let run = false
      for (let k = 0; k <= N; k++) {
        const f = k / N, a = f * ROUND
        // Satt angesetzt, dann wird der Pinsel trocken
        const wet = 1.04 - 0.42 * ease(0.15, 0.95, f) - 0.2 * edge
        const dry = 0.6 * noise(a * 2.6 + i * 0.05, 11 + (i % 5)) + 0.4 * noise(a * 9 + i * 1.7, 20 + i)
        const on = a > from && a < to && dry < wet
        const half = 0.047 * (0.7 + 0.35 * Math.sin(Math.PI * Math.min(1, f * 1.15 + 0.12)) + 0.12 * noise(a * 1.4, 2))
        const rad = 1.052 + 0.007 * Math.sin(a * 1.3 + 0.6) + v * half
        const t = START - a
        if (on) {
          if (!run) { g.lineWidth = (2 * half / hairs) * (1.25 + 0.7 * r()); g.globalAlpha = 0.72 + 0.28 * r(); g.beginPath(); run = true; g.moveTo(rad * Math.cos(t), rad * Math.sin(t)) }
          else g.lineTo(rad * Math.cos(t), rad * Math.sin(t))
        } else if (run) { g.stroke(); run = false }
      }
      if (run) g.stroke()
    }
    return s
  }

  function drawRing({ seconds, phase, share, length, still }: WaveState) {
    if (!print) return
    const { ring, track } = print
    const n = ring.width, x = Math.round(K * cx - n / 2), y = Math.round(K * cy - n / 2)
    const holding = phase === 1 || phase === 3
    if (holding && !still) held = seconds
    // Die Spur: So groß wird der Kreis.
    c.drawImage(track, x, y)
    let full = 0, fade = 1
    if (holding || (still && phase >= 0)) full = share
    else if (phase >= 0) {
      // Nach dem Halten trocknet der Strich weg. Gab es kein Halten, war da nie einer.
      const since = share * length
      if (justHeld(seconds - since)) { full = 1; fade = 1 - ease(0, Math.min(0.9, length * 0.3), since) }
    }
    if (full > 0 && fade > 0.004) {
      c.save()
      c.globalAlpha = fade
      if (full < 1) {
        c.setTransform(K * R, 0, 0, -K * R, K * cx, K * cy)
        // Vorn laufen die Borsten ungleich weit.
        const end = full * ROUND
        c.beginPath()
        for (let a = 0; a < end; a += 0.12) c.lineTo(1.22 * Math.cos(START - a), 1.22 * Math.sin(START - a))
        const lag = Math.min(end, 0.2)
        for (let i = 0; i <= 26; i++) {
          const rad = mix(1.12, 0.985, i / 26), b = START - end + lag * (0.15 + 0.85 * table[(i * 7) & 511]) * (i % 2 ? 1 : 0.55)
          c.lineTo(rad * Math.cos(b), rad * Math.sin(b))
        }
        for (let a = Math.max(0, end - lag); a > 0; a -= 0.12) c.lineTo(0.95 * Math.cos(START - a), 0.95 * Math.sin(START - a))
        // Auch der Ansatz ist ausgefranst, bis sich der Strich am Ende darüberlegt.
        for (let i = 0; i <= 26; i++) {
          const rad = mix(0.985, 1.12, i / 26), b = START - Math.min(end, 0.16) * table[(i * 11 + 90) & 511] * (i % 2 ? 1 : 0.35)
          c.lineTo(rad * Math.cos(b), rad * Math.sin(b))
        }
        c.closePath(); c.clip()
        c.setTransform(1, 0, 0, 1, 0, 0)
      }
      c.drawImage(ring, x, y)
      c.restore()
    }
  }
  const justHeld = (start: number) => Math.abs(held - start) < 0.4

  /** Gischt: löst sich oben von der Spitze, fällt beim Ausatmen und spritzt beim Aufschlag noch einmal */
  function drawSpray({ seconds, phase, share, still }: WaveState, open: number) {
    if (phase < 0 || phase === 3 || (still && phase === 2)) return
    const list: number[] = []
    for (const d of SPRAY) {
      const born = phase === 0 ? ease(d.from, d.from + 0.3, open) : 1
      const f = phase === 2 ? share : 0
      // Steht die Welle, wirft die Spitze immer neue Tropfen: hinaus, im Bogen hinab, dann der nächste.
      const fly = wrap(seconds * d.fly + d.push, 1)
      const size = d.size * born * (1 - ease(d.gone, d.gone + 0.3, f)) * mix(1, 1.25 * Math.sin(Math.PI * fly) ** 0.7, high)
      if (size < 0.002) continue
      const lift = (0.012 + 0.016 * high) * Math.sin(seconds * 0.8 + d.a), aside = 0.018 * high * Math.sin(seconds * 0.55 + 2 * d.a)
      // Beim Einatmen löst sie sich von der Spitze, danach gehört sie sich selbst.
      const far = phase === 0 ? open * open : 1, l = line.O
      const x0 = phase === 0 ? l[2 * STEPS] : tip[0], y0 = phase === 0 ? free : tip[1]
      const x = x0 - 0.1 + d.x * far + aside + 0.3 * f * d.push + 0.26 * high * (fly - 0.5), y = y0 + d.y * far + lift - (0.25 * f + 1.5 * f * f) * d.drop + high * (0.1 * fly - 0.3 * fly * fly + 0.04)
      const here = size * (phase === 2 ? ease(-0.6, -0.25, y) : 1)
      if (here > 0.0025) list.push(x, y, here, d.a)
    }
    if (phase === 2) {
      for (const d of SPLASH) {
        const f = (share - d.at) / d.long
        const size = d.size * Math.sin(Math.PI * f)
        if (f <= 0 || f >= 1 || size < 0.0025) continue
        list.push(d.x + d.go * f, -0.52 + d.up * 4 * f * (1 - f) + 0.02, size, d.a)
      }
    }
    if (!list.length) return
    c.fillStyle = C.line
    c.beginPath(); for (let i = 0; i < list.length; i += 4) blot(list[i], list[i + 1], list[i + 2] + Math.min(0.0045, 0.7 * list[i + 2]), list[i + 3]); c.fill()
    c.fillStyle = C.foam
    c.beginPath(); for (let i = 0; i < list.length; i += 4) blot(list[i], list[i + 1], list[i + 2], list[i + 3]); c.fill()
  }

  function drawHollow(state: WaveState, open: number) {
    const { O, I, G } = line
    // Die kleinen Wellen sind heller, sonst gingen sie vor der großen unter.
    c.fillStyle = bold > 1 ? C.mid : C.deep
    c.beginPath(); c.moveTo(-1.2, -1.2); along(O); along(I); c.lineTo(1.2, -1.2); c.closePath(); c.fill()
    c.save(); c.clip()
    // Streifen, die der Strömung folgen
    c.fillStyle = bold > 1 ? C.deep : C.mid
    c.beginPath()
    for (const [k, v, wide, u0, u1, drift] of BANDS) {
      // In den kleinen Wellen reichen die breiten Streifen, feine würden dort zu Gekritzel.
      if (bold > 1 && k % 2) continue
      const l: Point[] = [], n = 13, w = wide * (bold > 1 ? 1.25 : 1)
      for (let i = 0; i <= n; i++) {
        const u = mix(u0, u1, i / n)
        look(I, u, p); look(G, u, q)
        const d = v + drift * (u - 0.4) + 0.012 * Math.sin(u * 7 + k * 2)
        l.push([mix(p[0], q[0], d), mix(p[1], q[1], d)])
      }
      // Das Wasser strömt die hohle Seite hinauf, auch wenn die Welle steht.
      const run = open * 0.8 + state.seconds * 0.42
      stroke(c, l, (t) => w * Math.min(1, t * 5) * Math.min(1, (1 - t) * 2.4) * (0.55 + 0.9 * noise(t * 4 + run, k)))
    }
    c.fill()
    // Spritzer auf der dunklen Fläche
    c.fillStyle = C.foam
    c.beginPath()
    for (const d of bold > 1 ? FEW_DOTS : DOTS) {
      const way = (d.u - DOT_FROM) / DOT_WAY - state.seconds * d.go, f = way - Math.floor(way)
      const u = DOT_FROM + DOT_WAY * f - 0.12 * open, size = d.size * bold * ease(0.25, 0.8, open) * Math.min(1, 7 * f, 7 * (1 - f))
      if (size < 0.0015) continue
      look(I, u, p); look(G, u, q)
      blot(mix(p[0], q[0], d.v), mix(p[1], q[1], d.v), size, d.a)
    }
    c.fill()
    c.restore()
    // Kante der hohlen Seite
    c.fillStyle = C.line
    c.beginPath(); stroke(c, pts(I), (t) => bold * (0.005 + 0.005 * noise(t * 9, 4))); c.fill()
  }

  /** Ein Tropfen, unregelmäßig wie mit dem Messer ausgehoben */
  function blot(x: number, y: number, r: number, a: number) {
    const o: Point[] = []
    for (let i = 0; i < 6; i++) {
      const b = a + (i / 6) * TAU, m = 1.12 * r * (0.75 + 0.5 * table[(i * 31 + Math.floor(a * 90)) & 511])
      o.push([x + Math.cos(b) * m, y + Math.sin(b) * m])
    }
    smooth(c, o)
  }

  /** Setzt eine Hand an den Platz, an den sie bis jetzt gerollt ist, und gibt ihr die Größe, die dort gilt. */
  function roll(h: Shown, seconds: number) {
    if (h.kind === 'late') return
    const way = seconds * ROLL
    if (h.kind === 'front') {
      const at = wrap(h.own + way / 0.12, FAN_HANDS), i = Math.floor(at), t = at - i
      const [a, b, d, e] = [FAN[Math.max(0, i - 1)], FAN[i], FAN[i + 1], FAN[Math.min(FAN_HANDS, i + 2)]]
      const on = (k: number) => b[k] + 0.5 * t * (d[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * d[k] - e[k] + t * (3 * (b[k] - d[k]) + e[k] - a[k])))
      h.at = at
      h.u = Math.min(1, on(0)); h.w = on(1); h.turn = on(2); h.size = Math.max(0, on(3)); h.from = on(4)
      return
    }
    const first = h.u0, rim = h.kind === 'rim', low = rim ? 0.1 : INNER, span = rim ? 0.84 : INNER_SPAN
    const u = low + wrap(first - low + way, span)
    h.u = u
    h.size = h.own * (rim ? mix(0.15, 0.215, (u - 0.13) / 0.77) * ease(0.1, 0.2, u) * (1 - ease(0.87, 0.94, u))
      // Links oben bleibt das Papier frei.
      : mix(0.12, 0.2, u) * ease(0.2, 0.3, u) * (1 - ease(0.88, 0.98, u)) * ease(-0.06, 0.08, 0.25 + 0.75 * ease(0.3, 0.75, u) - h.w))
    h.from = rim ? 0.2 + 0.3 * (1 - u) : h.from
  }

  function drawFoam(state: WaveState, open: number, falling: boolean) {
    const { O, E } = line
    // Wohin die Hände greifen
    for (const h of hands) {
      roll(h, state.seconds)
      const t = clamp((open - h.from * 0.22) / (1 - h.from * 0.22))
      const grown = falling ? ease(0.17, 0.46, open) : t * (1.6 - 0.6 * t)
      h.now = h.size * grown * (h.kind === 'late' ? (falling ? 1 - ease(0.55, 0.98, open) : 0) : 1)
      // Winzige Krallen sähen aus wie Krümel, deshalb gehen sie schneller.
      h.now *= ease(0.045, 0.1, h.now)
      if (h.now < 0.02) continue
      const du = 0.03
      look(E, h.u, p); look(O, h.u, q); look(E, h.u - du, p2); look(O, h.u - du, q2)
      const x = mix(p[0], q[0], h.w), y = mix(p[1], q[1], h.w)
      const a = Math.atan2(y - mix(p2[1], q2[1], h.w), x - mix(p2[0], q2[0], h.w)) + h.turn + 0.06 * Math.sin(state.seconds * 0.9 + h.sway)
        // Steht die Welle, läuft ein Zug durch alle Hände: Nachbarn gehen mit, sonst schauten Spitzen unter dem Weiß hervor.
        // Die vorderen am Kamm liegen zu dicht dafür.
        + (h.kind === 'front' ? 0 : 0.1) * high * Math.sin(state.seconds * 1.5 - h.u * 8)
      h.x = x; h.y = y
      h.ca = Math.cos(a) * h.now; h.sa = Math.sin(a) * h.now
    }
    // Erst die Umrisse, dann das Weiß: So bleibt nur außen eine Linie stehen.
    outline(() => true)
    c.fillStyle = C.line
    c.beginPath(); stroke(c, pts(O), (t) => bold * (0.007 + 0.014 * noise(t * 8, 2)) * (1 - 0.6 * ease(0.85, 1, t))); c.fill()
    c.fillStyle = C.foam
    c.beginPath(); c.moveTo(O[0], O[1]); along(O); along(E, STEPS, 0); c.closePath(); c.fill()
    c.beginPath(); for (const h of [...hands].filter((h) => h.kind === 'front' && h.now >= 0.02).sort((m, n) => m.at - n.at)) c.lineTo(h.x - 0.25 * h.sa, h.y + 0.25 * h.ca); c.closePath(); c.fill()
    // Der Schaum reißt auf, wenn er ausläuft: Streifen von Wasser werden darin sichtbar.
    const torn = falling ? 1 - ease(0.06, 0.5, open) : 1 - ease(0, 0.14, open)
    if (torn > 0.01) {
      for (const tone of [0, 1]) {
        c.fillStyle = tone ? C.mid : C.light
        c.globalAlpha = Math.min(1, torn * 2.5)
        c.beginPath()
        for (const t of TEARS) {
          if (t.tone !== tone) continue
          const l: Point[] = []
          for (let i = 0; i <= 6; i++) {
            const u = t.u + (i / 6 - 0.5) * t.len * (0.35 + 0.65 * torn)
            look(E, u, p); look(O, u, q)
            const w = t.w - 0.03 * Math.sin((Math.PI * i) / 6)
            l.push([mix(p[0], q[0], w), mix(p[1], q[1], w)])
          }
          look(E, t.u, p); look(O, t.u, q)
          const fat = Math.min(0.02, Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.12) * torn * t.fat
          stroke(c, l, (f) => fat * 1.75 * Math.pow(f, 0.8) * Math.pow(1 - f, 0.42))
        }
        c.fill()
      }
      c.globalAlpha = 1
    }
    drawHands(() => true)
  }

  function outline(wanted: (h: Shown) => boolean) {
    c.strokeStyle = C.line
    for (const h of hands) if (h.kind === 'front' && h.now >= 0.02 && wanted(h)) {
      c.save(); c.transform(h.ca, h.sa, -h.sa, h.ca, h.x, h.y)
      c.lineWidth = 0.055 * bold; c.stroke(h.shape.white)
      c.restore()
    }
  }

  /** Eine Lage einer Hand malen, an ihrem Platz und in ihrer Größe */
  function lay(h: Shown, color: string, path: Path2D) {
    const k = K * R * os
    c.setTransform(k * h.ca, -k * h.sa, -k * h.sa, -k * h.ca, K * (cx + (ox + h.x * os) * R), K * (cy - (oy + h.y * os) * R))
    c.fillStyle = color
    c.fill(path)
  }

  function drawHands(wanted: (h: Shown) => boolean) {
    const list = hands.filter((h) => h.now >= 0.02 && wanted(h))
    // Im Fächer liegt die obere Hand auf der unteren, und nur eine leere wechselt vom Ende an den Anfang.
    const fan = list.filter((h) => h.kind === 'front').sort((m, n) => n.at - m.at)
    // Die Unterkante ist ein Stück: erst alles Weiß, dann alle Striche. So verdeckt keine Hand die andere.
    const rim = list.filter((h) => h.kind === 'rim')
    for (const h of rim) lay(h, C.light, h.shape.shade)
    for (const h of rim) lay(h, C.foam, h.shape.white)
    for (const h of rim) lay(h, C.line, h.shape.line)
    for (const h of [...fan, ...list.filter((h) => h.kind === 'inner' || h.kind === 'late')]) {
      if (h.kind !== 'front') lay(h, C.light, h.shape.pool)
      lay(h, C.light, h.shape.shade)
      lay(h, C.foam, h.shape.white)
      lay(h, C.line, h.shape.line)
    }
    unit(c)
  }

  /** Höhe der Dünung an der Stelle x. Bricht die Welle, hebt der Schwall sie rechts kurz an. */
  function heights(s: (typeof SWELLS)[number], state: WaveState, open: number, falling: boolean) {
    const y: number[] = [], push = falling ? Math.sin(Math.PI * open) ** 2 * s.push : 0
    for (let i = 0; i < 7; i++) {
      y.push(mix(s.calm[i], s.full[i], open) + push * Math.exp(-((i - 3.9) ** 2) / 2.4) + (0.01 + 0.012 * low) * Math.sin(state.seconds * 0.9 - i * 1.7 + s.seed))
    }
    return (x: number) => {
      const t = clamp((x + 1.1) / 2.2) * 6, k = Math.min(5, Math.floor(t)), f = t - k
      const a = y[Math.max(0, k - 1)], b = y[k], d = y[k + 1], e = y[Math.min(6, k + 2)]
      return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)))
    }
  }

  /**
   * Beim Halten rollt vor der großen Welle eine kleinere nach der anderen durch: Sie hebt sich links aus dem Meer,
   * rollt sich ein, bricht und läuft rechts aus. Gezeichnet wird sie wie die große, nur kleiner. Alle beginnen und
   * enden im selben Halten, deshalb hängt auch hier nichts am Bild davor.
   */
  function drawRollers(state: WaveState) {
    const { phase, share, length, seconds, still } = state
    if (still || phase !== 1) return
    const life = Math.min(3.1, length * 0.7), rest = length - life, n = Math.max(1, Math.round(rest / 1.3) + 1)
    const sea = heights(SWELLS[0], state, 1, false)
    for (let i = 0; i < n; i++) {
      const f = (share * length - (n > 1 ? (rest * i) / (n - 1) : rest / 2)) / life
      if (f <= 0 || f >= 1) continue
      const falling = f > 0.56, open = falling ? 1 - ease(0.56, 1, f) : ease(0, 0.5, f)
      const size = [0.36, 0.29, 0.33][i % 3], x = mix(-0.72, 0.66, f)
      ;({ line, hands } = small)
      os = size; bold = 2
      ox = x
      oy = sea(x) + 0.05 - FLOOR * size - 0.2 * size * (1 - ease(0, 0.3, open))
      shape(open, falling)
      for (const k of KEYS) {
        // Allein im Meer läuft sie nach beiden Seiten aus.
        const l = line[k]
        for (let j = 0; j < l.length; j += 2) {
          const x = l[j]
          l[j + 1] = mix(-0.8 - 1.1 * ease(0.55, 1.2, Math.abs(x)), l[j + 1], ease(-1.2, -0.12, x) * (1 - ease(0.4, 1.1, x)))
        }
      }
      unit(c)
      const own = { ...state, seconds: seconds + 7 * i }
      drawHollow(own, open)
      drawFoam(own, open, falling)
    }
    ;({ line, hands } = big)
    ox = oy = 0; os = bold = 1
    unit(c)
  }

  function drawSea(state: WaveState, open: number, falling: boolean) {
    for (const s of SWELLS) {
      const y = heights(s, state, open, falling)
      const rim: Point[] = []
      for (let i = 0; i <= 26; i++) { const x = -1.1 + (i / 26) * 2.2; rim.push([x, y(x)]) }
      c.fillStyle = C.foam
      c.beginPath(); c.moveTo(-1.2, -1.2); for (const [a, b] of rim) c.lineTo(a, b); c.lineTo(1.2, -1.2); c.closePath(); c.fill()
      const slide = 0.16 * open
      for (const tone of [0, 1, 2]) {
        c.fillStyle = [C.deep, C.light, C.mid][tone]
        c.beginPath()
        for (const t of s.tongues) {
          if (t.tone !== tone) continue
          const l: Point[] = [], x0 = t.x - slide + (0.025 + 0.02 * low) * Math.sin(state.seconds * 0.6 + t.k)
          if (x0 - t.len / 2 > 1 || x0 + t.len / 2 < -1) continue
          for (let i = 0; i <= 8; i++) {
            const x = x0 + (i / 8 - 0.5) * t.len
            l.push([x, y(x) - t.deep * (1 + 0.35 * open) - 0.012 * Math.sin((Math.PI * i) / 8) - 0.012 * (i / 8)])
          }
          const fat = t.fat * (1 + 0.45 * open)
          stroke(c, l, (f) => fat * 1.75 * Math.pow(f, 0.8) * Math.pow(1 - f, 0.42))
        }
        c.fill()
      }
      c.fillStyle = C.line
      c.beginPath(); stroke(c, rim, (t) => 0.004 + 0.005 * noise(t * 7, s.seed)); c.fill()
    }
  }

  return {
    draw,
    coarser() {
      if (rough < 0.55) return false
      rough *= 0.75
      return true
    },
    refresh,
  }
}

/** Mischt zwei Farben (#rrggbb) */
const blend = (a: string, b: string, t: number) =>
  '#' + [1, 3, 5].map((i) => Math.round(mix(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), t)).toString(16).padStart(2, '0')).join('')

/** Eine Farbe (#rrggbb) mit Deckkraft */
function alpha(color: string, a: number) {
  const all = parseInt(color.slice(1), 16)
  return `rgb(${(all >> 16) & 255} ${(all >> 8) & 255} ${all & 255} / ${a})`
}
