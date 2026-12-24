// Das Holz des Baums: Stamm mit Wurzelansatz, Äste, Zweige und das tote Holz des alten Baums.
//
// Stamm und Wurzeln sind ein einziges Netz. Rund um den Stamm laufen Spalten von Punkten nach unten, je Wurzel
// gleich viele. Am Kragen dicht über dem Moos biegt jedes Bündel nach außen und wird zur Wurzel, die sich
// noch einmal gabelt. So gibt es keine Ansatzkanten. Nach oben drehen sich die Spalten um den Stamm, mit
// ihnen die Rippen, die Risse der Rinde und die Bahn aus totem Holz: Alles folgt derselben Faser.
//
// Der Aufbau des Netzes hängt nur davon ab, wie viele Triebe es gibt, die Form auch von angebrochenen.

import { add, clamp01, cross, lerp, mul, sub, unit, type Vec } from '../body/math.ts'
import { dice, LIMBS } from './plan.ts'
import { SOIL, soilAt } from './pot.ts'

const TURN = Math.PI / 180
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const UP: Vec = [0, 1, 0]
/** Waagerechte Richtung: 0 = rechts, 90 = nach vorn, 180 = links */
export const flat = (deg: number): Vec => [Math.cos(deg * TURN), 0, Math.sin(deg * TURN)]

/** Ein Punkt auf einem Weg, 0 = Anfang, 1 = Ende */
export function pointOn(points: Vec[], t: number): Vec {
  const x = clamp01(t) * (points.length - 1)
  const i = Math.min(points.length - 2, Math.floor(x))
  const f = x - i
  const a = points[i]
  const b = points[i + 1]
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
}

/** Sammelt Punkte und Dreiecke. Was die Werte bedeuten, steht an `Form` in src/tree/grow.ts. */
export class Mesh {
  spot: Float32Array
  normal: Int8Array
  skin: Float32Array
  look: Uint8Array
  index: Uint32Array
  points = 0
  corners = 0

  /** `expected` = so viele Punkte werden es ungefähr. Reicht der Platz nicht, wächst er mit. */
  constructor(expected: number) {
    this.spot = new Float32Array(3 * expected)
    this.normal = new Int8Array(4 * expected)
    this.skin = new Float32Array(4 * expected)
    this.look = new Uint8Array(4 * expected)
    this.index = new Uint32Array(6 * expected)
  }

  room(points: number, corners: number) {
    const bigger = <T extends Float32Array | Int8Array | Uint8Array | Uint32Array>(old: T, size: number): T => {
      if (size <= old.length) return old
      const next = new (old.constructor as new (n: number) => T)(Math.max(size, old.length * 2))
      next.set(old)
      return next
    }
    const n = this.points + points
    this.spot = bigger(this.spot, n * 3)
    this.normal = bigger(this.normal, n * 4)
    this.skin = bigger(this.skin, n * 4)
    this.look = bigger(this.look, n * 4)
    this.index = bigger(this.index, this.corners + corners)
  }
  triangle(a: number, b: number, c: number) {
    this.index[this.corners++] = a
    this.index[this.corners++] = b
    this.index[this.corners++] = c
  }
  /** Setzt einen Punkt ohne Senkrechte und liefert seine Nummer. */
  point(x: number, y: number, z: number, along: number, thick: number, around: number, dead = 0, hollow = 0, deep = 0) {
    const i = this.points++
    this.spot[i * 3] = x
    this.spot[i * 3 + 1] = y
    this.spot[i * 3 + 2] = z
    const k = i * 4
    this.skin[k] = along
    this.skin[k + 1] = thick
    this.skin[k + 2] = around
    this.skin[k + 3] = 0
    this.look[k] = clamp01(dead) * 255
    this.look[k + 1] = clamp01(hollow) * 255
    this.look[k + 2] = clamp01(deep) * 255
    this.look[k + 3] = 0
    return i
  }

  /**
   * Ein runder Ast entlang eines Wegs, Ring für Ring. Die Ringe drehen sich dabei nicht um sich selbst.
   * `along` = wo die Rinde beginnt und wie viel davon auf eine Einheit kommt. `holder` = woran er sitzt: Am
   * Ansatz bekommt er das Licht wie dessen Oberfläche, so sieht man keine Kante.
   */
  tube(path: Vec[], sides: number, radius: ArrayLike<number>, along: [from: number, each: number], fresh = 0, dead = 0, twist = 0, holder?: { way: Vec; blend: number[] }) {
    const last = path.length - 1
    this.room((last + 1) * (sides + 1), last * sides * 6 + sides * 3)
    const first = this.points
    let side: Vec = [0, 0, 1]
    let gone = along[0]
    for (let i = 0; i <= last; i++) {
      const p = path[i]
      const a = path[Math.max(0, i - 1)]
      const b = path[Math.min(last, i + 1)]
      const wide = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1
      const way = unit(sub(b, a))
      side = unit(sub(side, mul(way, side[0] * way[0] + side[1] * way[1] + side[2] * way[2])))
      if (side[0] === 0 && side[1] === 0 && side[2] === 0) side = unit(cross(way, [1, 0.01, 0]))
      const other = cross(way, side)
      if (i > 0) gone += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]) * along[1]
      const r = radius[i]
      // Wie schnell der Ast dünner wird, neigt die Oberfläche.
      const lean = Math.max(-1, Math.min(1.2, (radius[Math.max(0, i - 1)] - radius[Math.min(last, i + 1)]) / wide))
      for (let k = 0; k <= sides; k++) {
        const angle = (k / sides) * 2 * Math.PI + twist * i
        const c = Math.cos(angle)
        const s = Math.sin(angle)
        const x = side[0] * c + other[0] * s
        const y = side[1] * c + other[1] * s
        const z = side[2] * c + other[2] * s
        const at = this.point(p[0] + x * r, p[1] + y * r, p[2] + z * r, gone, r, k / sides, dead)
        const long = 127 / Math.hypot(1, lean)
        this.normal[at * 4] = (x + way[0] * lean) * long
        this.normal[at * 4 + 1] = (y + way[1] * lean) * long
        this.normal[at * 4 + 2] = (z + way[2] * lean) * long
        this.normal[at * 4 + 3] = fresh
        if (holder && holder.blend[i] > 0.02) {
          const from = sub([this.spot[at * 3], this.spot[at * 3 + 1], this.spot[at * 3 + 2]], path[0])
          const up = from[0] * holder.way[0] + from[1] * holder.way[1] + from[2] * holder.way[2]
          const out = unit(sub(from, mul(holder.way, up)))
          const m = holder.blend[i]
          const n = unit([0, 1, 2].map((q) => lerp(this.normal[at * 4 + q] / 127, out[q], m)) as Vec)
          for (let q = 0; q < 3; q++) this.normal[at * 4 + q] = n[q] * 127
        }
        if (i < last && k < sides) {
          this.triangle(at, at + 1, at + sides + 1)
          this.triangle(at + 1, at + sides + 2, at + sides + 1)
        }
      }
    }
    // Die Spitze schließen
    const end = first + last * (sides + 1)
    for (let k = 1; k < sides - 1; k++) this.triangle(end, end + k, end + k + 1)
  }
}

/** Wie der Baum gerade steht. Alles, wonach sich das Holz richtet */
export interface Stand {
  /** Seine Größe in Trieben, auch angebrochene */
  n: number
  /** So viele Triebe kommen vor, der jüngste vielleicht noch ohne Größe. */
  shoots: number
  /** So viele davon gab es schon. Neuere Äste und Zweige wachsen gerade. */
  standing: number
  high: number
  /** Halbe Dicke des Stamms am Fuß, ohne den Ansatz der Wurzeln */
  thick: number
  pot: number
  foot: number
}

/** Schwung des Stamms: Höhe, nach rechts, nach vorn, im Verhältnis zur Höhe */
const SWING: Vec[] = [
  [0, 0, 0],
  [0.05, 0.014, -0.008],
  [0.14, 0.074, -0.042],
  [0.27, 0.15, -0.074],
  [0.41, 0.092, -0.028],
  [0.55, -0.064, 0.052],
  [0.67, -0.104, 0.078],
  [0.79, -0.052, 0.036],
  [0.9, 0.024, 0.056],
  [1, 0.03, 0.098],
]
function swing(s: number, axis: 1 | 2) {
  let i = 0
  while (i < SWING.length - 2 && SWING[i + 1][0] <= s) i++
  const a = SWING[Math.max(0, i - 1)]
  const b = SWING[i]
  const c = SWING[i + 1]
  const d = SWING[Math.min(SWING.length - 1, i + 2)]
  const wide = c[0] - b[0]
  const t = clamp01((s - b[0]) / wide)
  const m0 = ((c[axis] - a[axis]) / (c[0] - a[0] || 1)) * wide
  const m1 = ((d[axis] - b[axis]) / (d[0] - b[0] || 1)) * wide
  const t2 = t * t
  const t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * b[axis] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[axis] + (t3 - t2) * m1
}

/** Die Wurzeln rund um den Stamm. `turn` wie bei den Ästen, `bend` biegt sie zur Seite, `fork` spreizt ihre Gabel. */
const ROOTS = [
  { turn: 6, strong: 0.95, long: 0.95, bend: 0.2, fork: 0.24 },
  { turn: 56, strong: 0.8, long: 0.85, bend: -0.3, fork: 0.2 },
  { turn: 108, strong: 1, long: 1, bend: 0.24, fork: 0.26 },
  { turn: 163, strong: 1.12, long: 1, bend: -0.16, fork: 0.25 },
  { turn: 214, strong: 0.82, long: 0.8, bend: 0.3, fork: 0.22 },
  { turn: 262, strong: 0.95, long: 1, bend: -0.25, fork: 0.24 },
  { turn: 312, strong: 0.85, long: 0.9, bend: 0.28, fork: 0.2 },
]
/** So weit dreht sich die Faser bis zur Spitze um den Stamm, im Bogenmaß. */
const TWIST = 3
/** Stellen auf dem Weg einer Wurzel, vom Kragen bis zur Spitze */
const ROOT_ROWS = [0, 0.05, 0.11, 0.18, 0.26, 0.35, 0.45, 0.56, 0.68, 0.8, 0.9, 1]
/** Ab hier gabelt sie sich. */
const SPLIT = 0.4
/** So weit reicht ihr Rücken zu beiden Seiten herum. Der Rest liegt in der Erde. */
const ARCH = 118 * TURN

/** Die Spalten rund um den Stamm, `half` je halber Wurzel */
function columnsOf(half: number) {
  const gaps = ROOTS.map((r, i) => (r.turn + (i === 0 ? ROOTS[ROOTS.length - 1].turn - 360 : ROOTS[i - 1].turn)) / 2)
  const list: { angle: number; around: number; ridge: number; strong: number }[] = []
  ROOTS.forEach((r, i) => {
    const from = gaps[i]
    const to = i + 1 < ROOTS.length ? gaps[i + 1] : gaps[0] + 360
    for (let k = 0; k < half * 2; k++) {
      const q = k / (half * 2)
      const deg = q < 0.5 ? lerp(from, r.turn, q * 2) : lerp(r.turn, to, q * 2 - 1)
      list.push({ angle: deg * TURN, around: (deg - gaps[0]) / 360, ridge: 1 - Math.abs(2 * q - 1) ** 1.6, strong: r.strong })
    }
  })
  list.push({ ...list[0], angle: list[0].angle + 2 * Math.PI, around: 1 })
  return list
}
const FINE = columnsOf(4)
const PLAIN = columnsOf(2)
/** In der Mitte zwischen der zweiten und der dritten Wurzel beginnt vorn das tote Holz und folgt von dort der Faser. */
const DEAD_AT = FINE[2 * 8].angle

/** Der ausgebleichte Aststumpf (Jin): von welcher Stelle des Stamms, wohin, wie lang und wann er kommt */
const STUMPS = [{ at: 0.33, off: 0.55, rise: 8, reach: 0.17, size: 0.3, from: 85, to: 340, bend: 34 }]
/** Wie weit die Fasern an der Bruchstelle vorstehen, ringsum, in seiner halben Dicke */
const SPLINTERS = [1.9, 0.5, -0.35, 0.3, 1.15, 0.1, -0.5, 0.55]

/** Weiches Rauschen auf dem Mantel, ringsum ohne Naht, −1 bis 1. `times` = wie viele Beulen ringsum Platz haben */
function burls(times: number, rows: number, seed: number) {
  const grid = Float32Array.from({ length: times * (rows + 2) }, (_, i) => dice((i % times) + seed, Math.floor(i / times)) * 2 - 1)
  return (around: number, up: number) => {
    const x = around * times
    const i = Math.floor(x)
    const j = Math.floor(up)
    const u = x - i
    const v = up - j
    const su = u * u * (3 - 2 * u)
    const sv = v * v * (3 - 2 * v)
    const a = j * times + (i % times)
    const b = j * times + ((i + 1) % times)
    return (grid[a] * (1 - su) + grid[b] * su) * (1 - sv) + (grid[a + times] * (1 - su) + grid[b + times] * su) * sv
  }
}
const lumpAt = burls(4, 12, 300)
const knotAt = burls(7, 25, 340)

export interface Trunk {
  /** Seine Mitte von unten nach oben, gleich verteilt */
  points: Vec[]
  /** Halbe Dicke ohne Rippen und Wulste */
  thickAt: (s: number) => number
}

const TRUNK_POINTS = 44

/** Stamm, Wurzelansatz und totes Holz am Stamm */
export function growTrunk(mesh: Mesh, stand: Stand, limbs: { at: number; turn: number; thick: number }[]): Trunk {
  const { n, shoots, high, thick, pot, foot } = stand
  const old = smooth(3, 46, n)
  /** Wie knorrig er ist */
  const gnarl = smooth(30, 320, n)
  /** Wie weit die Wurzeln schon über das Moos laufen */
  const rooted = (1 - Math.exp(-Math.max(0, n - 4) / 58)) ** 1.15
  const dead = deadOf(n)
  const cave = smooth(120, 470, n)

  const bow = lerp(0.6, 1.1, smooth(0, 34, n))
  const bent = smooth(-7, 9, n)
  // Ein Keim wächst in einem einzigen weichen Bogen, der Schwung kommt mit den Jahren.
  const middle = (s: number): Vec => [
    lerp(0.2 * s * (1 - s * 0.72), swing(s, 1) * bow, bent) * high,
    foot + s * high,
    swing(s, 2) * high * bow * bent,
  ]
  // Ganz oben ist auch ein junger Stamm nur noch so dünn wie der Stiel, der dort weitergeht.
  const taper = (s: number) => lerp((0.3 + 0.7 * (1 - s) ** 0.9) * lerp(0.42, 1, smooth(1, 0.8, s)), 0.07 + 0.93 * (1 - s) ** 1.18, old)
  const flare = lerp(lerp(0.3, 0.8, smooth(1, 12, n)), lerp(0.55, 0.26, smooth(60, 365, n)), old)
  const thickAt = (s: number) => thick * (taper(s) + flare * Math.exp((-s * high) / (thick * 1.35 + 0.004)))

  // Der Kragen: Darüber ist es Stamm, darunter sind es Wurzeln. Bei der jungen Pflanze liegt er in der Erde.
  const collar = (0.012 + lerp(-0.005, thick * 0.62, rooted)) / high
  const list = shoots > 24 ? FINE : PLAIN
  const rings = shoots > 24 ? 54 : 42
  const columns = list.length - 1
  const half = columns / ROOTS.length / 2

  mesh.room((rings + 2) * (columns + 1) + ROOT_ROWS.length * (ROOTS.length * 2 * (half + 1) + 1), (rings + 1 + ROOT_ROWS.length) * (columns + 2 * ROOTS.length) * 6)
  const first = mesh.points
  const firstCorner = mesh.corners
  const spot = mesh.spot

  const stumps = STUMPS.map((j) => ({ ...j, g: smooth(j.from, j.to, n) })).filter((j) => j.g > 0)
  /** Wie tief eine Stelle im toten Holz liegt, 0 = am Rand, im Bogenmaß */
  const deadAt = (angle: number, s: number, wide: number) => {
    if (dead === 0) return -1
    const long = s < 0.1 ? lerp(0.6, 1, s / 0.1) : s < 0.26 ? 1 : 1 - smooth(0.26, 0.26 + 0.5 * dead, s) * 1.15
    const wander = 0.09 * Math.sin(s * 23 + 0.5) * dead
    let inner = dead * 0.4 * long - (1 - dead) * 0.1 - Math.abs(angle - DEAD_AT - wander)
    // Um jeden Aststumpf herum ist die Rinde ebenfalls weg, nach unten läuft das aus.
    for (const j of stumps) {
      const off = ((s - j.at) * high) / wide
      inner = Math.max(inner, j.g * (0.95 * j.size + 0.08) - Math.hypot(angle - DEAD_AT - j.off, off < 0 ? off * 0.42 : off) * (1 - 0.35 * j.g) - (1 - j.g) * 0.1)
    }
    return inner
  }
  /** Die kleine Höhlung im toten Holz: 1 = Mitte, 0 = Rand */
  const caveAt = (angle: number, s: number) => cave - Math.hypot((angle - DEAD_AT + 0.03) / 0.2, (s - 0.2) / 0.036)

  const tone = (dist: number) => (dead > 0 ? 0.5 + dist : 0)

  // Der Stamm, Ring für Ring
  let e1: Vec = [1, 0, 0]
  const collarRing: number[] = []
  for (let i = 0; i <= rings; i++) {
    const s = collar + (1 - collar) * (i / rings) ** 1.12
    const p = middle(s)
    // Je dicker der Stamm, desto weiter schaut er voraus. Sonst schnitten sich die Ringe innen an der Biegung.
    const ahead = 0.012 + (thickAt(s) / high) * 0.9
    const slope = unit(sub(middle(Math.min(1, s + ahead)), middle(Math.max(0, s - ahead))))
    // Unten liegen die Ringe waagerecht, sonst schaute der Fuß auf einer Seite aus der Erde.
    const way = unit([slope[0] * smooth(collar, collar + 0.16, s), slope[1], slope[2] * smooth(collar, collar + 0.16, s)])
    e1 = unit(sub(e1, mul(way, e1[0] * way[0] + e1[1] * way[1] + e1[2] * way[2])))
    const e2 = cross(e1, way)
    const turn = TWIST * (s - collar)
    const wide = thickAt(s)
    const up = (s - collar) * high
    const rib = 0.44 * rooted * Math.exp(-up / (thick * 1.9 + 0.001)) + gnarl * 0.17 * (1 - s * 0.7)
    const rough = gnarl * (1 - s * 0.45)
    const valley = 0.75 * rooted * Math.exp(-up / (thick * 1.6)) + 0.35 * gnarl * (1 - s)
    const near = limbs.flatMap((l) => {
      const size = l.thick * 1.5 + 0.002
      const off = ((s - l.at) * high) / size
      return Math.abs(off) < 2.6 ? [{ turn: l.turn, size, most: l.thick * 0.42 * Math.exp(-off * off) }] : []
    })
    for (let k = 0; k <= columns; k++) {
      const c = list[k]
      const angle = c.angle + turn
      let r = wide * (1 + rib * (c.strong * c.ridge - 0.52))
      if (gnarl > 0) r += wide * (rough * (0.13 * lumpAt(c.around, s * 10 + 0.4) + 0.07 * knotAt(c.around, s * 23)) + gnarl * 0.07 * Math.sin(2 * angle + s * 8 + 0.6))
      // Wo ein Ast sitzt, schwillt der Stamm an.
      for (const l of near) {
        const aside = (Math.atan2(Math.sin(angle - l.turn), Math.cos(angle - l.turn)) * r) / l.size
        r += l.most * Math.exp(-aside * aside)
      }
      const inner = deadAt(c.angle, s, wide)
      const hole = dead > 0 ? caveAt(c.angle, s) : -1
      if (dead > 0) {
        // Das tote Holz liegt etwas tiefer, an seinen Rändern wölbt sich die lebende Rinde auf.
        r *= 1 - 0.13 * smooth(-0.02, 0.26, inner) + 0.075 * dead * Math.exp(-(((inner + 0.13) / 0.1) ** 2)) - 0.34 * smooth(-0.1, 0.8, hole)
      }
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      const at = mesh.point(
        p[0] + (e1[0] * cos + e2[0] * sin) * r,
        p[1] + (e1[1] * cos + e2[1] * sin) * r,
        p[2] + (e1[2] * cos + e2[2] * sin) * r,
        s,
        r,
        c.around,
        tone(inner),
        0.5 + hole * 0.5,
        (1 - c.ridge) * valley,
      )
      if (i === 0) collarRing.push(r)
      if (i === rings || k === columns) continue
      mesh.triangle(at, at + columns + 1, at + 1)
      mesh.triangle(at + 1, at + columns + 1, at + columns + 2)
    }
  }
  // Die Spitze läuft rund zu.
  const crown = middle(1.004)
  const peak = mesh.point(crown[0], crown[1], crown[2], 1, thickAt(1), 0.5)
  for (let k = 0; k < columns; k++) mesh.triangle(peak - columns - 1 + k, peak, peak - columns + k)

  // Die Wurzeln. Ihre erste Reihe ist der unterste Ring des Stamms.
  const base = middle(collar)
  const each = 2 * (half + 1)
  const row = ROOTS.length * each + 1
  const firstRoot = mesh.points
  const id = (i: number, t: number, j: number) => {
    if (t > 0) return firstRoot + (t - 1) * row + i * each + j
    return first + (i === ROOTS.length ? columns : i * half * 2 + (j > half ? j - 1 : j))
  }
  const ways = ROOTS.map((root, i) => {
    const deg = root.turn
    const out = flat(deg)
    const from = collarRing[i * half * 2 + half]
    const room = (pot * 0.93) / Math.hypot(out[0] / SOIL.wide, out[2] / SOIL.deep) - from
    const long = Math.max(0, Math.min((0.07 + 0.25 * rooted) * root.long + thick * 0.9, room)) * smooth(3, 42, n)
    return { out, aside: [-out[2], 0, out[0]] as Vec, from, long, size: thick * (0.22 + 0.26 * root.strong) }
  })
  const over = (x: number, z: number) => soilAt(x / pot, z / pot) * pot
  for (let t = 1; t < ROOT_ROWS.length; t++) {
    const u = ROOT_ROWS[t]
    const blend = smooth(0, 0.46, u) * smooth(4, 30, n)
    for (let i = 0; i <= ROOTS.length; i++) {
      const w = ways[i % ROOTS.length]
      const root = ROOTS[i % ROOTS.length]
      const part = clamp01((u - SPLIT) / (1 - SPLIT))
      const split = smooth(SPLIT, SPLIT + 0.3, u)
      const wide = w.size * (1 - 0.8 * u ** 0.8)
      const v = 1 - u
      // Der Rücken der Wurzel: erst am Stamm hinunter, dann flach über das Moos und zuletzt hinein
      const lift = base[1] - over(base[0] + w.out[0] * w.from, base[2] + w.out[2] * w.from)
      const path = (k: number, uu: number) => {
        const vv = 1 - uu
        const pp = clamp01((uu - SPLIT) / (1 - SPLIT))
        const shorter = k === (i % 2) ? 1 - 0.2 * pp : 1
        const far = w.from + 3 * vv * vv * uu * (0.16 * Math.max(0, lift)) + (3 * vv * uu * uu * 0.4 + uu ** 3) * w.long * shorter
        const swerve = w.long * (root.bend * uu * uu + 0.11 * Math.sin(uu * 8 + i * 2) * uu) + (k === 0 ? -1 : 1) * w.long * root.fork * pp ** 1.25
        const x = base[0] + w.out[0] * far + w.aside[0] * swerve
        const z = base[2] + w.out[2] * far + w.aside[2] * swerve
        // Keine wächst über den Rand der Schale hinaus.
        const inside = Math.min(1, (0.92 * pot) / Math.hypot(x / SOIL.wide, z / SOIL.deep))
        return [x * inside, z * inside]
      }
      const sizeNow = wide * (1 - 0.24 * split)
      const above =
        v * v * v * lift + 3 * v * v * u * 0.16 * lift + 3 * v * u * u * (sizeNow * 1.7) - u ** 5 * (sizeNow * 1.4 + 0.012) + sizeNow * 0.3 * Math.sin(u * 9 + i * 1.7) * u * v * 2
      for (let k = 0; k < 2; k++) {
        const [x, z] = path(k, u)
        const [xa, za] = path(k, Math.max(0, u - 0.05))
        const [xb, zb] = path(k, Math.min(1, u + 0.05))
        const heading = unit([xb - xa + w.out[0] * 0.0004, 0, zb - za + w.out[2] * 0.0004])
        const across: Vec = [-heading[2], 0, heading[0]]
        const y = over(x, z) + above
        const drop = 3 * v * v * (0.16 - 1) * lift + 6 * v * u * (sizeNow * 1.7 - 0.16 * lift) - 3 * u * u * (sizeNow * 1.7) - 5 * u ** 4 * (sizeNow * 1.4 + 0.012)
        const go = Math.hypot(xb - xa, zb - za) / (Math.min(1, u + 0.05) - Math.max(0, u - 0.05)) + 0.002
        const steep = Math.hypot(go, drop)
        // Senkrecht zum Rücken: am Stamm nach außen, auf dem Moos nach oben
        const oy = go / steep
        const oh = -drop / steep
        for (let j = 0; j <= half; j++) {
          if (i === ROOTS.length && (k > 0 || j > 0)) break
          const column = i === ROOTS.length ? columns : i * half * 2 + k * half + j
          const c = list[column]
          const r = collarRing[column]
          const off = c.angle - (i === ROOTS.length ? root.turn + 360 : root.turn) * TURN
          // Drei Querschnitte: der Bogen des Stamms, der Rücken der ganzen Wurzel und der ihrer halben
          const whole = ((k + j / half) - 1) * ARCH
          const alone = ((2 * j) / half - 1) * ARCH
          const tall = sizeNow * 0.9
          const px = lerp(wide * Math.sin(whole), sizeNow * 0.74 * Math.sin(alone), split)
          const pd = lerp(tall * (1 - Math.cos(whole)), tall * 0.86 * (1 - Math.cos(alone)), split)
          const ax = lerp(r * Math.sin(off), px, blend)
          const ad = lerp(w.from - r * Math.cos(off), pd, blend)
          const cx = x + across[0] * ax - heading[0] * oh * ad
          const cz = z + across[2] * ax - heading[2] * oh * ad
          const down = Math.abs(lerp(whole, alone, split))
          // Ihre Ränder liegen immer in der Erde, auch wo das Moos eine Mulde hat.
          const cy = down > 1.7 ? lerp(y - oy * ad, Math.min(y - oy * ad, over(cx, cz) - 0.013), blend) : y - oy * ad
          mesh.point(
            cx,
            cy,
            cz,
            collar - (u * (w.long + Math.max(0, lift))) / high,
            lerp(r, wide * 4.4 * (1 - 0.2 * part), blend),
            c.around,
            tone(deadAt(c.angle, collar, thick) - u * 0.55),
            0,
            lerp((1 - c.ridge) * 0.75, (down / ARCH) * 0.8, blend) * rooted,
          )
        }
      }
    }
  }
  for (let t = 0; t + 1 < ROOT_ROWS.length; t++)
    for (let i = 0; i < ROOTS.length; i++)
      for (let j = 0; j < each; j++) {
        const next = j === each - 1
        // Oben am Kragen haben beide Hälften dieselbe Mitte und Nachbarn denselben Rand.
        const a = id(i, t, j)
        const b = next ? id(i + 1, t, 0) : id(i, t, j + 1)
        const c = id(i, t + 1, j)
        const d = next ? id(i + 1, t + 1, 0) : id(i, t + 1, j + 1)
        if (a !== b) mesh.triangle(a, b, c)
        mesh.triangle(b, d, c)
      }

  // Die Senkrechten aus dem Netz selbst: Jeder Punkt bekommt das Mittel seiner Flächen. So fängt jede Mulde Licht.
  const count = mesh.points - first
  const sum = new Float32Array(count * 3)
  const index = mesh.index
  for (let i = firstCorner; i < mesh.corners; i += 3) {
    const a = index[i] * 3
    const b = index[i + 1] * 3
    const c = index[i + 2] * 3
    const ux = spot[b] - spot[a]
    const uy = spot[b + 1] - spot[a + 1]
    const uz = spot[b + 2] - spot[a + 2]
    const vx = spot[c] - spot[a]
    const vy = spot[c + 1] - spot[a + 1]
    const vz = spot[c + 2] - spot[a + 2]
    const x = uy * vz - uz * vy
    const y = uz * vx - ux * vz
    const z = ux * vy - uy * vx
    for (let corner = i; corner < i + 3; corner++) {
      const q = (index[corner] - first) * 3
      sum[q] += x
      sum[q + 1] += y
      sum[q + 2] += z
    }
  }
  /** Zwei Punkte an derselben Stelle bekommen dieselbe Senkrechte, sonst sähe man dort eine Naht. */
  const join = (p: number, q: number) => {
    for (let a = 0; a < 3; a++) {
      const i = (p - first) * 3 + a
      const j = (q - first) * 3 + a
      sum[i] = sum[j] = sum[i] + sum[j]
    }
  }
  for (let i = 0; i <= rings; i++) join(first + i * (columns + 1), first + i * (columns + 1) + columns)
  for (let t = 1; t < ROOT_ROWS.length; t++) {
    join(id(0, t, 0), id(ROOTS.length, t, 0))
    if (ROOT_ROWS[t] <= SPLIT) for (let i = 0; i < ROOTS.length; i++) join(id(i, t, half), id(i, t, half + 1))
  }
  for (let i = 0; i < count; i++) {
    const x = sum[i * 3]
    const y = sum[i * 3 + 1]
    const z = sum[i * 3 + 2]
    const long = 127 / (Math.hypot(x, y, z) || 1)
    const k = (first + i) * 4
    mesh.normal[k] = x * long
    mesh.normal[k + 1] = y * long
    mesh.normal[k + 2] = z * long
    mesh.normal[k + 3] = 0
  }

  return { points: Array.from({ length: TRUNK_POINTS + 1 }, (_, i) => middle(i / TRUNK_POINTS)), thickAt }
}

/** Wie viel totes Holz der Baum zeigt, 0 bis 1. Es beginnt lange nach der Stufe „Bonsai" und kommt sehr langsam. */
export const deadOf = (n: number) => smooth(75, 430, n)

export interface Way {
  points: Vec[]
  /** Wohin er außen zeigt, von oben gesehen. Steht schon fest, bevor er eine Länge hat. */
  toward: Vec
  /** Halbe Dicke am Anfang und am Ende */
  thick: number
  tip: number
}

/** Halbe Dicke eines Zweigs, an dem so viele Triebe hängen */
export const twigThick = (carried: number) => 0.0021 * Math.max(0, carried) ** 0.42

/** Ein Weg mit zwei Biegungen: Anfang, zwei Griffe und Ende */
export interface Curve {
  a: Vec
  b: Vec
  c: Vec
  d: Vec
}
export function curveAt({ a, b, c, d }: Curve, t: number): Vec {
  const v = 1 - t
  const wa = v * v * v
  const wb = 3 * v * v * t
  const wc = 3 * v * t * t
  const wd = t * t * t
  return [
    a[0] * wa + b[0] * wb + c[0] * wc + d[0] * wd,
    a[1] * wa + b[1] * wb + c[1] * wc + d[1] * wd,
    a[2] * wa + b[2] * wb + c[2] * wc + d[2] * wd,
  ]
}

/** Knicke eines Asts: wo sie sitzen und wohin er dort abbiegt, in Grad (zur Seite, nach oben) */
const KINKS = LIMBS.map((_, i) => {
  let hand = dice(i, 41) < 0.5 ? -1 : 1
  let side = 0
  let up = 0
  return [0.16, 0.34, 0.52, 0.7, 0.86].map((at, j) => {
    hand = -hand
    // Er kommt nach jedem Knick wieder auf seine Richtung zurück.
    const nextSide = hand * (12 + 20 * dice(i * 8 + j, 42))
    const nextUp = hand * (dice(i * 8 + j, 43) < 0.5 ? -1 : 1) * (4 + 11 * dice(i * 8 + j, 44))
    const kink = { at: at + (dice(i * 8 + j, 45) - 0.5) * 0.07, side: nextSide - side, up: nextUp - up }
    side = nextSide
    up = nextUp
    return kink
  })
})
const LIMB_STEPS = 18
const SPRIG_STEPS = 12

/** Alle Äste. Liefert ihren Weg, daran sitzen die Zweige mit dem Laub. */
export function growLimbs(
  mesh: Mesh,
  stand: Stand,
  trunk: Trunk,
  carried: number[],
  grown: (birth: number) => number,
  /** So weit hört ein Ast vor dem Rand seiner Wolke auf. */
  back: (limb: number) => number,
): Way[] {
  const { n, shoots, standing, high, thick } = stand
  const old = smooth(3, 46, n)
  const crooked = smooth(8, 130, n)
  const heavy = smooth(60, 365, n)
  const ways: Way[] = LIMBS.map((l) => ({ points: trunk.points, toward: flat(l.turn), thick, tip: thick * 0.2 }))
  LIMBS.forEach((l, i) => {
    if (i === 0 || l.birth > shoots) return
    const g = grown(l.birth)
    const parent = ways[l.from]
    const start = pointOn(parent.points, l.at)
    const mature = 1 - Math.exp(-Math.max(0, n - l.birth) / (18 + l.birth * 0.5))
    const early = lerp(0.86, 0.34, smooth(3, 14, l.birth))
    // Ein alter Baum wächst mehr in die Breite als in die Höhe.
    const long = g * high * l.reach * lerp(early, 1, mature) * lerp(1, 1.16, smooth(50, 365, n))
    const steep = lerp(l.birth < 12 ? 50 : 38, l.rise, smooth(4, 44, n))
    const steps = l.from === 0 ? LIMB_STEPS : SPRIG_STEPS
    const points: Vec[] = [start]
    let p = start
    let outer: Vec = [0, 0, 0]
    for (let k = 0; k < steps; k++) {
      const u = (k + 0.5) / steps
      // Junge Äste gehen im Bogen nach oben.
      let rise = steep + lerp(-6, 34, old) * (1 - u) ** 2 + (1 - old) * 18 * (u - 0.4) - (old * 9 + heavy * 5) * Math.sin(u * Math.PI) + (12 + heavy * 8) * u ** 3
      let turn = l.turn + old * 12 * Math.sin(u * 5.3 + i * 1.7) * (0.4 + 0.6 * u)
      for (const kink of KINKS[i]) {
        const past = smooth(kink.at - 0.05, kink.at + 0.05, u) * crooked
        turn += kink.side * past
        rise += kink.up * past
      }
      const way = flat(turn)
      const f = Math.cos(rise * TURN) * (long / steps)
      p = [p[0] + way[0] * f, p[1] + Math.sin(rise * TURN) * (long / steps), p[2] + way[2] * f]
      points.push(p)
      if (u > 0.7) outer = add(outer, mul(way, Math.cos(rise * TURN)))
    }
    // Die Wolke sitzt in der Mitte über seinem Ende. Er hört unter ihr auf, statt als kahler Stock herauszuschauen.
    const toward = unit(outer)
    const shift = mul(toward, -back(i))
    points.forEach((q, k) => (points[k] = add(q, mul(shift, (k / steps) ** 2))))

    const holder = l.from === 0 ? trunk.thickAt(l.at) : lerp(parent.thick, parent.tip, l.at ** 0.8)
    const size = Math.min(holder * 0.66, 0.0037 * Math.max(0.4, carried[i]) ** 0.6) * lerp(0.3, 1, g) * (g > 0 ? 1 : 0)
    const tip = Math.min(size * 0.6, twigThick(carried[i] * 0.5))
    ways[i] = { points, toward, thick: size, tip }
    const step = long / steps
    const radius = points.map((_, k) => {
      const t = k / steps
      // Am Ansatz wird er breiter, dort, wo er aus dem Stamm kommt. An den Knicken sitzen kleine Knoten.
      const free = Math.max(0, k * step - holder * 0.9)
      const inside = smooth(0, holder * 0.9 + 0.0001, k * step)
      let r = lerp(size, tip, t ** 0.75) * (1 + 0.5 * Math.exp(-free / (size * 1.3 + 0.0001))) * lerp(0.45, 1, inside)
      for (const kink of KINKS[i]) r *= 1 + 0.12 * crooked * Math.exp(-(((t - kink.at) / 0.035) ** 2))
      return r
    })
    const way = unit(sub(pointOn(parent.points, l.at + 0.02), pointOn(parent.points, l.at - 0.02)))
    const blend = points.map((_, k) => Math.exp(-Math.max(0, k * step - holder * 0.8) / (size * 1.1 + 0.0001)))
    mesh.tube(points, l.from === 0 ? 9 : 7, radius, [i * 3.1, 1 / high], l.birth > standing ? 64 : 0, 0, 0.12, { way, blend })
  })
  return ways
}

export function growStumps(mesh: Mesh, stand: Stand, trunk: Trunk) {
  const { n, shoots, high, thick } = stand
  /** Ein totes Stück Ast, vorn abgebrochen. `thickOf` = halbe Dicke nach dem Weg, 0 bis 1 */
  const broken = (points: Vec[], thickOf: (t: number, k: number) => number, seed: number, holder: { way: Vec; blend: number[] }) => {
    const last = points.length - 1
    const radius = points.map((_, k) => thickOf(k / last, k))
    mesh.tube(points, SPLINTERS.length, radius, [seed, 1 / high], 0, 1, 0.12, holder)
    const way = unit(sub(points[last], points[last - 1]))
    for (let k = 0; k <= SPLINTERS.length; k++) {
      const at = (mesh.points - SPLINTERS.length - 1 + k) * 3
      const far = SPLINTERS[k % SPLINTERS.length] * radius[last]
      for (let q = 0; q < 3; q++) mesh.spot[at + q] += way[q] * far
    }
  }
  for (const j of STUMPS) {
    if (shoots <= j.from) continue
    const g = smooth(j.from, j.to, n)
    const wide = trunk.thickAt(j.at)
    const holds = unit(sub(pointOn(trunk.points, j.at + 0.02), pointOn(trunk.points, j.at - 0.02)))
    const turn = (DEAD_AT + TWIST * j.at + j.off) / TURN
    const size = Math.min(wide * 0.62, thick * j.size) * g ** 0.5
    const inside = wide * 0.8
    const long = high * j.reach * g
    const walk = (start: Vec, far: number, steps: number, way: (u: number) => [turn: number, rise: number]) => {
      const points: Vec[] = [start]
      for (let k = 0; k < steps; k++) {
        const [side, up] = way((k + 0.5) / steps)
        const f = Math.cos(up * TURN) * (far / steps)
        points.push(add(points[k], [flat(side)[0] * f, Math.sin(up * TURN) * (far / steps), flat(side)[2] * f]))
      }
      return points
    }
    const steps = 11
    const main = walk(pointOn(trunk.points, j.at), inside + long, steps, (u) => [turn + j.bend * u * u + 12 * Math.sin(u * 8), j.rise + 22 * Math.sin(u * 3.4)])
    const out = main.map((_, k) => Math.max(0, (k / steps) * (inside + long) - inside))
    // Am Stamm ein breiter Wulst, dann knorrig und bis zur Bruchstelle noch kräftig
    broken(main, (_, k) => size * (0.8 * Math.exp((-out[k] / (long + 0.0001)) * 6) + 0.52 - 0.2 * (out[k] / (long + 0.0001))) * (1 + 0.1 * Math.sin(k * 2.3)), 40, {
      way: holds,
      blend: out.map((o) => Math.exp(-o / (size * 1.2 + 0.0001))),
    })
    // Aus ihm kommt ein kürzerer Rest, steil nach oben.
    const fork = walk(pointOn(main, 0.66), long * 0.4, 5, (u) => [turn + j.bend - 30 + 24 * u, 74 - 26 * u])
    broken(fork, (t) => size * (0.36 - 0.17 * t), 47, { way: holds, blend: fork.map(() => 0) })
  }
}
