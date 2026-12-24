// Lässt den Baum nach dem Bauplan (src/tree/plan.ts) wachsen und liefert seine Form: Holz, Blätter,
// Polster unter den Blättern und Blüten. Alles rechnet allein aus seiner Größe (Zahl der Triebe, auch
// angebrochene: 2,5 = der dritte ist halb ausgewachsen) und der Zahl der Blüten. Gleiche Zahlen geben immer den
// gleichen Baum. Beim Wachsen kommen Triebe dazu, alles Vorhandene wird nur etwas länger und dicker.
//
// Maße: Die Schale ist beim alten Baum 1 breit. 0,0,0 ist die Mitte auf dem Brett, y zeigt nach oben,
// z zum Betrachter.

import { add, clamp01, cross, lerp, mul, sub, unit, type Vec } from '../body/math.ts'
import { BLOSSOMS, dice, LIMBS, MOST_BLOSSOMS, MOST_SHOOTS, SHOOTS } from './plan.ts'
import { SOIL } from './pot.ts'

/** Alles, was für einen Stand auf die Grafikeinheit kommt. `…Spot` ändert sich beim Wachsen, der Rest nicht. */
export interface Form {
  /** Punkte des Holzes (3) */
  woodSpot: Float32Array
  /** Senkrechte (3) und ob das Stück gerade erst wächst: 0 = nein, 64 = neuer Ast, 127 = Stiel einer neuen Blüte */
  woodNormal: Int8Array
  /** Weg entlang des Asts, Dicke, Winkel als Kosinus und Sinus */
  woodSkin: Float32Array
  woodIndex: Uint32Array
  /** Je Blatt: Ansatz (3) und Länge */
  leafSpot: Float32Array
  /** Je Blatt: Richtung (3) und wie weit es sich biegt; Oberseite (3) und Zufall; Lage in der Wolke (3) und Reihenfolge beim Entfalten */
  leafTurn: Int8Array
  /** Je Blatt: wie frisch es ist, wie weit oben es liegt, Breite, Zufall */
  leafLook: Uint8Array
  /** Je Polster: Mitte (3) und Halbmesser */
  padSpot: Float32Array
  /** Je Blüte: Mitte (3) und Halbmesser */
  bloomSpot: Float32Array
  /** Je Blüte: Blickrichtung (3) und Zufall, davon hängt ihre Drehung ab */
  bloomTurn: Int8Array
}

/** Wie weit er ist: Triebe (auch angebrochene) und Blüten */
export interface Size {
  shoots: number
  blooms: number
}

export interface Tree extends Size {
  /** So viele Triebe hatte er vor dem Wachsen. */
  shootsBefore: number
  form: Form
  /** Derselbe Baum vor dem Wachsen: gleich viele Teile, das Neue hat noch keine Größe. */
  before: Pick<Form, 'woodSpot' | 'leafSpot' | 'padSpot' | 'bloomSpot'> | null
  /** Wo der neueste Trieb sitzt und von welcher Seite man ihn sieht. Je kürzer diese Richtung, desto freier steht er. */
  newest: Vec
  newestSide: Vec
  /** Dasselbe für die neueste Blüte */
  bloom: Vec | null
  bloomSide: Vec
  /** Wie hoch er reicht, jetzt und vor dem Wachsen. Danach richtet sich die Kamera. */
  top: number
  topBefore: number
}

const TURN = Math.PI / 180
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** Nach 365 Trainings wachsen Stamm und Höhe nur noch langsam, sonst passte der Baum nicht mehr in seine Schale. */
const ripe = (n: number) => (n <= 365 ? n : 365 + (n - 365) * 0.22)
/** Alter des Baums, 0 bis etwa 1 bei einem Jahr mit einem Training am Tag. Am Anfang geht es schnell. */
const age = (n: number) => Math.log1p(1.3 * ripe(n)) / Math.log1p(1.3 * 365)

/** Höhe des Stamms */
export const heightOf = (n: number) => 0.115 + 1.24 * age(n) - 0.17 * smooth(50, 365, n)
/** Wie groß die Schale ist. Eine junge Pflanze steht in einer kleineren. */
export const potOf = (n: number) => 0.38 + 0.62 * Math.min(1, age(n)) ** 0.82
/** Wie viel Höhe das Bild zeigt */
export const viewOf = (n: number) => 0.58 + 1.44 * age(n) - 0.2 * smooth(50, 365, n)

/** Schwung des Stamms: Höhe, nach rechts, nach vorn, im Verhältnis zur Höhe */
const SWING: Vec[] = [
  [0, 0, 0],
  [0.05, 0.012, -0.004],
  [0.14, 0.07, -0.022],
  [0.28, 0.152, -0.045],
  [0.43, 0.075, -0.02],
  [0.58, -0.078, 0.03],
  [0.72, -0.092, 0.055],
  [0.86, 0.0, 0.07],
  [1, 0.03, 0.1],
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

const UP: Vec = [0, 1, 0]
/** Blätter richten sich nach dem Licht. Es kommt von links vorn oben. */
const LIGHT = unit([-0.3, 0.72, 0.62])
const flat = (deg: number): Vec => [Math.cos(deg * TURN), 0, Math.sin(deg * TURN)]

const TRUNK_STEPS = 44
const LIMB_STEPS = 10
/** So viele Blätter hat ein Trieb höchstens. */
const LEAVES = 26

interface Way {
  points: Vec[]
  /** Dicke am Anfang und am Ende */
  thick: number
  tip: number
}

/** Ein Punkt auf einem Weg, 0 = Anfang, 1 = Ende */
function pointOn(points: Vec[], t: number): Vec {
  const x = clamp01(t) * (points.length - 1)
  const i = Math.min(points.length - 2, Math.floor(x))
  const f = x - i
  const a = points[i]
  const b = points[i + 1]
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
}

/** Baut runde Äste aus Wegen: Ring für Ring, die Ringe drehen sich auf dem Weg nicht um sich selbst. */
class Wood {
  spot: number[] = []
  normal: number[] = []
  skin: number[] = []
  index: number[] = []

  tube(points: Vec[], sides: number, thickAt: (t: number, angle: number) => number, start = 0, fresh = 0, knobby = false) {
    const first = this.spot.length / 3
    const last = points.length - 1
    let side: Vec = [0, 0, 1]
    let gone = start
    for (let i = 0; i <= last; i++) {
      const p = points[i]
      const along = unit(sub(points[Math.min(last, i + 1)], points[Math.max(0, i - 1)]))
      side = unit(sub(side, mul(along, side[0] * along[0] + side[1] * along[1] + side[2] * along[2])))
      if (side[0] === 0 && side[1] === 0 && side[2] === 0) side = unit(cross(along, [1, 0.01, 0]))
      const other = cross(along, side)
      if (i > 0) gone += Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1], p[2] - points[i - 1][2])
      const t = i / last
      // Wie schnell der Ast dünner wird, neigt die Oberfläche.
      const thin = thickAt(Math.max(0, t - 0.02), 0) - thickAt(Math.min(1, t + 0.02), 0)
      const step = Math.hypot(...sub(points[Math.min(last, i + 1)], points[Math.max(0, i - 1)])) || 1
      const lean = Math.min(1.2, (thin / 0.04) * (Math.min(last, i + 1) - Math.max(0, i - 1)) / last / step)
      for (let k = 0; k < sides; k++) {
        const angle = (k / sides) * 2 * Math.PI
        const c = Math.cos(angle)
        const s = Math.sin(angle)
        const r = thickAt(t, angle)
        const out: Vec = [side[0] * c + other[0] * s, side[1] * c + other[1] * s, side[2] * c + other[2] * s]
        this.spot.push(p[0] + out[0] * r, p[1] + out[1] * r, p[2] + out[2] * r)
        // Wulste und Rillen am Stamm fangen das Licht verschieden.
        const swell = knobby && r > 0 ? (thickAt(t, angle - 0.12) - thickAt(t, angle + 0.12)) / (0.24 * r) : 0
        const n = unit([
          out[0] + along[0] * lean + (other[0] * c - side[0] * s) * swell,
          out[1] + along[1] * lean + (other[1] * c - side[1] * s) * swell,
          out[2] + along[2] * lean + (other[2] * c - side[2] * s) * swell,
        ])
        this.normal.push(n[0] * 127, n[1] * 127, n[2] * 127, fresh)
        this.skin.push(gone, r, c, s)
        if (i < last) {
          const a = first + i * sides + k
          const b = first + i * sides + ((k + 1) % sides)
          this.index.push(a, b, a + sides, b, b + sides, a + sides)
        }
      }
    }
    // Die Spitze schließen
    const end = first + last * sides
    for (let k = 1; k < sides - 1; k++) this.index.push(end, end + k, end + k + 1)
  }
}

/** Reihenfolge, in der die Blätter eines Büschels dazukommen: gleichmäßig verteilt, egal wie viele es sind */
const ORDER = Array.from({ length: LEAVES }, (_, j) => (j * 7 + 3) % LEAVES)

/**
 * Rechnet die Form für einen Stand aus. `shoots` und `blooms` legen fest, wie viele Teile es gibt, `rooted` und
 * `settled`, wie viele Triebe und Blüten davon schon da waren: Die übrigen entfalten sich beim Wachsen.
 */
function shape(n: number, records: number, shoots: number, blooms: number, standing = shoots - 1, settled = blooms): Form & Pick<Tree, 'newest' | 'newestSide' | 'bloom' | 'bloomSide' | 'top'> {
  const grown = (birth: number) => clamp01(n - birth + 1)
  const pot = potOf(n)
  const high = heightOf(n)
  const old = smooth(3, 46, n)
  const foot = (SOIL.y + SOIL.dome) * pot - 0.012

  // Wie viele Triebe jeder Ast trägt, der Ast allein und mit allem, was an ihm hängt
  const own = LIMBS.map(() => 0)
  for (let k = 1; k <= shoots; k++) own[SHOOTS[k - 1].limb] += Math.max(k === 1 ? 1 : 0, grown(k))
  const carried = [...own]
  for (let i = LIMBS.length - 1; i > 0; i--) if (LIMBS[i].from > 0) carried[LIMBS[i].from] += carried[i]

  const wood = new Wood()

  // Die Blattwolken: 0 = einzelne Blätter an Zweigen, 1 = dichte Büschel, die sich zu Wolken fügen
  const cloud = smooth(4, 15, n)
  const tuftSize = (0.052 + 0.122 / (n + 1) ** 0.3) * smooth(0, 6, n)
  const spread = 0.048 + 0.16 / (n + 1) ** 0.6
  const wideOf = (limb: number) => spread * Math.sqrt(Math.max(0, own[limb] - 1)) * 1.02

  // Der Stamm
  const bow = lerp(0.6, 1.1, smooth(0, 34, n))
  const bent = smooth(-7, 9, n)
  const trunk: Vec[] = Array.from({ length: TRUNK_STEPS + 1 }, (_, i) => {
    const s = i / TRUNK_STEPS
    // Ein Keim wächst in einem einzigen weichen Bogen, der Schwung kommt mit den Jahren.
    return [lerp(0.2 * s * (1 - s * 0.72), swing(s, 1) * bow, bent) * high, foot + s * high, swing(s, 2) * high * bow * bent]
  })
  const thick = 0.0053 * (ripe(n) + 0.5) ** 0.5
  const trunkThick = (s: number, angle = 0) => {
    const up = Math.max(0, (s * high) / (thick * 1.5 + 0.004))
    const flare = Math.exp(-up * 1.05) * lerp(0.35, lerp(0.9, 0.62, smooth(100, 365, n)), old)
    const taper = lerp(0.42 + 0.58 * (1 - s), 0.15 + 0.85 * (1 - s) ** 0.95, old)
    const ribs = old * (Math.sin(angle * 5 + 0.6) * 0.2 + Math.sin(angle * 3 + 2.1) * 0.15) * Math.exp(-up * 0.45)
    const knobs = old * 0.055 * (Math.sin(angle * 2 + s * 21) + Math.sin(angle * 3 - s * 34 + 1.3))
    return thick * (taper + flare) * (1 + ribs + knobs * (1 - s))
  }
  // Er beginnt senkrecht unter der Erde, sonst stünde der schräge Fuß auf einer Seite in der Luft. Nach unten
  // wird er noch breiter, so läuft er schräg in das Moos.
  const root = [2, 1].map((i): Vec => [trunk[0][0], trunk[0][1] - i * Math.min(thick * 0.8, 0.02), trunk[0][2]])
  const below = root.length / (TRUNK_STEPS + root.length)
  wood.tube([...root, ...trunk], 18, (t, angle) => trunkThick(Math.max(0, (t - below) / (1 - below)), angle) * (1 + 0.3 * Math.max(0, 1 - t / below)), 0, 0, true)

  // Freiliegende Wurzeln: Sie laufen über das Moos und verschwinden darin.
  const rooted = smooth(22, 160, n)
  if (shoots > 20) {
    for (let k = 0; k < 7; k++) {
      const turn = k * 51.4 + 14 + (dice(k, 5) - 0.5) * 26
      const wish = (0.1 + 0.2 * rooted) * (0.75 + 0.5 * dice(k, 6)) * (0.4 + 0.6 * smooth(20, 60, n))
      // Keine Wurzel wächst über den Rand der Schale hinaus.
      const room = pot * 0.8 / Math.hypot(Math.cos(turn * TURN) / SOIL.wide, Math.sin(turn * TURN) / SOIL.deep) - thick * 0.5
      const long = Math.min(wish, room)
      const size = thick * (0.46 + 0.2 * dice(k, 7)) * smooth(20, 70, n)
      const points = Array.from({ length: 9 }, (_, i): Vec => {
        const t = i / 8
        const way = flat(turn + 18 * Math.sin(t * 4 + k) * t)
        const r = thick * 0.5 + long * t
        const ground = SOIL.y * pot + SOIL.dome * pot * (1 - (r / (SOIL.wide * pot)) ** 2)
        return [way[0] * r, ground + size * (1.5 * (1 - t) ** 3 + 0.45 - 1.6 * t * t), way[2] * r]
      })
      wood.tube(points, 7, (t) => size * (1 - 0.72 * t))
    }
  }

  // Die Äste
  const ways: Way[] = LIMBS.map(() => ({ points: trunk, thick, tip: thick * 0.2 }))
  const alive = LIMBS.map((l, i) => i === 0 || l.birth <= shoots)
  LIMBS.forEach((l, i) => {
    if (i === 0 || !alive[i]) return
    const g = i === 0 ? 1 : grown(l.birth)
    const parent = ways[l.from]
    const start = pointOn(parent.points, l.at)
    const mature = 1 - Math.exp(-Math.max(0, n - l.birth) / (18 + l.birth * 0.5))
    const early = lerp(0.86, 0.34, smooth(3, 14, l.birth))
    // Ein alter Baum wächst mehr in die Breite als in die Höhe.
    const long = g * high * l.reach * lerp(early, 1, mature) * lerp(1, 1.16, smooth(50, 365, n))
    const steep = lerp(l.birth < 12 ? 50 : 38, l.rise, smooth(4, 44, n))
    const points: Vec[] = [start]
    let p = start
    for (let k = 0; k < LIMB_STEPS; k++) {
      const u = (k + 0.5) / LIMB_STEPS
      const rise = steep + lerp(12, 34, old) * (1 - u) ** 2 - old * 9 * Math.sin(u * Math.PI) + 12 * u ** 3
      const turn = l.turn + old * 27 * Math.sin(u * 7.3 + i * 1.7) * (0.4 + 0.6 * u)
      const way = flat(turn)
      const f = Math.cos(rise * TURN) * (long / LIMB_STEPS)
      p = [p[0] + way[0] * f, p[1] + Math.sin(rise * TURN) * (long / LIMB_STEPS), p[2] + way[2] * f]
      points.push(p)
    }
    // Die Wolke sitzt in der Mitte über seinem Ende. Er hört unter ihr auf, statt als kahler Stock herauszuschauen.
    const back = mul(unit([p[0] - points[7][0], 0, p[2] - points[7][2]]), -wideOf(i) * 0.42 * cloud)
    points.forEach((q, k) => (points[k] = add(q, mul(back, (k / LIMB_STEPS) ** 2))))
    const most = (l.from === 0 ? trunkThick(l.at) : lerp(parent.thick, parent.tip, l.at)) * 0.66
    const size = Math.min(most, 0.0037 * Math.max(0.4, carried[i]) ** 0.6) * lerp(0.3, 1, g) * (g > 0 ? 1 : 0)
    const tip = Math.min(size * 0.6, 0.0042)
    ways[i] = { points, thick: size, tip }
    wood.tube(points, 7, (t) => lerp(size, tip, t ** 0.8) * (1 + 0.45 * Math.exp(-t * 22)), i * 3.1, l.birth > standing ? 64 : 0)
  })

  // Die Triebe mit ihren Blättern
  // Die Plätze der Blätter ändern sich erst spät, sonst schwebten einige neben ihrem Zweig.
  const loose = cloud ** 1.5
  // Zuerst sitzen die Blätter dicht um das Ende ihres Zweigs, später liegen sie außen auf dem Büschel.
  const dense = smooth(10, 42, n)
  const around = lerp(0.16, 0.72, dense)
  // Beim sehr alten Baum hat jeder Trieb wieder weniger, dafür gibt es viel mehr Triebe.
  const many = n < 5 ? 3 : Math.min(LEAVES, 3 + 12.5 * Math.log(n / 5), LEAVES * Math.sqrt(480 / n))
  const leafSize = 0.175 * (n + 0.35) ** -0.215 * lerp(1, 0.8, smooth(5, 16, n) - smooth(30, 200, n) * 0.6)
  const leafSpot = new Float32Array(shoots * LEAVES * 4)
  const leafTurn = new Int8Array(shoots * LEAVES * 12)
  const leafLook = new Uint8Array(shoots * LEAVES * 4)
  const padSpot = new Float32Array(shoots * 4)
  let newest: Vec = trunk[TRUNK_STEPS]
  let newestSide: Vec = [0, 0, 0]
  let top = 0

  // Mitte, Breite und Richtung der Blattwolke an jedem Ast
  const clouds = LIMBS.map((l, i) => {
    const { points } = ways[i]
    const end = points[points.length - 1]
    const way = i === 0 ? flat(l.turn) : unit([end[0] - points[7][0], 0, end[2] - points[7][2]])
    const middle = i === 0 ? add(end, mul(way, -wideOf(0) * 0.42 * cloud)) : ([...end] as Vec)
    middle[1] += cloud * tuftSize * (i === 0 ? 0.1 : 0.28)
    return { middle, way, side: cross(UP, way) as Vec, wide: wideOf(i), tangent: unit(sub(end, points[points.length - 3])) }
  })

  // Im alten Baum sind die Zweige so klein, dass weniger Stücke genügen.
  const twigSteps = shoots > 130 ? 3 : 5
  const tufts: { limb: number; tip: Vec; middle: Vec; bulge: Vec }[] = []
  for (let k = 1; k <= shoots; k++) {
    const { limb, slot } = SHOOTS[k - 1]
    const g = k === 1 ? 1 : grown(k)
    const c = clouds[limb]
    const way = ways[limb]
    // Platz in der Wolke: Von der Mitte aus geht es im Kreis nach außen, wie bei den Kernen einer Sonnenblume.
    const angle = slot * 2.39996 + limb * 1.9
    const far = spread * Math.sqrt(slot)
    const inner = c.wide > 0 ? far / (c.wide + 0.02) : 0
    const x = Math.cos(angle) * far * 1.2
    const z = Math.sin(angle) * far * 0.92
    const dome = c.wide * (limb === 0 ? 0.62 : 0.42)
    const y = dome * (1 - inner * inner) - dome * 0.35 + (dice(k, 1) - 0.5) * tuftSize * 0.42 * cloud
    const middle: Vec = [
      c.middle[0] + c.way[0] * x + c.side[0] * z,
      c.middle[1] + y,
      c.middle[2] + c.way[2] * x + c.side[2] * z,
    ]

    // Der Zweig dorthin. Der erste Trieb eines Asts sitzt an seinem Ende und braucht keinen.
    let from = pointOn(way.points, limb === 0 ? 0.62 : 0.4)
    let along = limb === 0 ? UP : c.tangent
    let tip = way.points[way.points.length - 1]
    if (slot > 0) {
      from = pointOn(way.points, limb === 0 ? lerp(0.99, 0.86, dice(k, 2)) : lerp(1, 0.55, dice(k, 2) * (0.35 + 0.65 * cloud)))
      const under: Vec = [middle[0], middle[1] - tuftSize * lerp(0.2, 0.42, dense) * loose, middle[2]]
      tip = [lerp(from[0], under[0], g), lerp(from[1], under[1], g), lerp(from[2], under[2], g)]
      const sag = tuftSize * 0.09 * g
      const points = Array.from({ length: twigSteps + 1 }, (_, i): Vec => {
        const t = i / twigSteps
        const p: Vec = [lerp(from[0], tip[0], t), lerp(from[1], tip[1], t), lerp(from[2], tip[2], t)]
        p[1] -= sag * Math.sin(Math.PI * t) * cloud
        return p
      })
      const size = Math.min(way.tip * 1.05, 0.0042) * lerp(0.5, 1, g) * (g > 0 ? 1 : 0)
      wood.tube(points, 4, (t) => size * (1 - 0.45 * t), k, k > standing ? 64 : 0)
      along = unit(add(sub(under, from), [0, 0.02, 0]))
    }
    if (k === shoots) {
      newest = slot > 0 ? middle : tip
      // Hinten in seiner Wolke oder an einem Ast hinter dem Stamm wäre er von vorn verdeckt.
      const branch = limb === 0 ? 0 : 0.55
      newestSide = mul([(newest[0] - c.middle[0]) / (c.wide + 0.02) + c.way[0] * branch, 0, (newest[2] - c.middle[2]) / (c.wide + 0.02) + c.way[2] * branch], cloud)
    }

    const height = clamp01(0.5 + (y / (dome + 0.02)) * 0.5)
    // Das Polster füllt die Mitte des Büschels, sonst sähe man zwischen den Stielen hindurch.
    padSpot.set([middle[0], middle[1] - tuftSize * 0.1 * dense * dense, middle[2], tuftSize * lerp(0.25, 0.47, dense) * smooth(11, 17, n) * g], (k - 1) * 4)
    // Wie die Wolke an dieser Stelle gewölbt ist: Davon hängt ab, ob ein Blatt Licht bekommt.
    const bulge = unit([
      (c.way[0] * x + c.side[0] * z) / (c.wide + tuftSize),
      0.75,
      (c.way[2] * x + c.side[2] * z) / (c.wide + tuftSize),
    ])
    tufts.push({ limb, tip, middle, bulge })

    const young = k === shoots ? 1 : k === shoots - 1 ? 0.45 : k === shoots - 2 ? 0.2 : 0
    const twist = dice(k, 3) * 6.283
    const pair = k === 1
    const c2 = Math.cos(twist)
    const s2 = Math.sin(twist)
    // So stehen die Blätter eines Zweigs flach im Licht, statt sich gegenseitig zu verdecken.
    const across: Vec = pair ? [0.97, 0, -0.2] : unit(cross(LIGHT, along))
    for (let j = 0; j < LEAVES; j++) {
      const at = ((k - 1) * LEAVES + j) * 4
      const roll = dice(k * 32 + j, 11)
      const roll2 = dice(k * 32 + j, 12)
      const there = pair && j === 2 ? smooth(4, 7, n) : clamp01(many - j)

      // Junge Triebe: Die Blätter sitzen einzeln und wechselnd am Zweig.
      const hand = j % 2 === 1 ? 1 : -1
      let ax: number, ay: number, az: number
      let back = 0
      // Das neueste Laub ist etwas größer, damit man es auch im alten Baum findet.
      let size = leafSize * (0.86 + 0.28 * roll) * (k === shoots ? 1 + 0.2 * cloud : 1)
      if (pair && j < 2) {
        const s = j === 0 ? -1 : 1
        const lift = lerp(1.25, j === 0 ? 0.6 : 0.86, smooth(0, 1, n))
        ax = across[0] * s
        ay = lift
        az = across[2] * s + 0.12
        size = leafSize * (j === 0 ? 1.0 : 0.88) * lerp(0.26, 1, smooth(0, 1, n)) * lerp(1, 0.88, cloud)
      } else if (j === 0) {
        ax = along[0]
        ay = along[1] * 0.75 + 0.12
        az = along[2]
      } else {
        back = 0.24 * j + 0.06
        const wide = j < 3 ? hand * 0.95 : Math.cos(j * 2.4) * 0.95
        ax = along[0] * 0.5 + across[0] * wide
        ay = along[1] * 0.5 + across[1] * wide + (j < 3 ? 0.16 : 0.16 + Math.sin(j * 2.4) * 0.4)
        az = along[2] * 0.5 + across[2] * wide
        size *= 1 - 0.07 * Math.min(4, j)
      }
      const reach = slot > 0 ? Math.min(1, back) : back * 0.4
      let bx = lerp(tip[0], from[0], reach)
      let by = lerp(tip[1], from[1], reach)
      let bz = lerp(tip[2], from[2], reach)
      let fx = LIGHT[0] + ax * -0.1
      let fy = LIGHT[1] + 0.2
      let fz = LIGHT[2]

      // Ältere Triebe: Die Blätter liegen wie Schindeln auf einem kleinen Büschel und zeigen nach unten außen.
      const o = ORDER[j]
      const dy = 1 - ((o + 0.5) / LEAVES) * 1.3
      const ring = Math.sqrt(Math.max(0, 1 - dy * dy))
      const phi = o * 2.39996 + (roll - 0.5) * 0.5
      const dx0 = Math.cos(phi) * ring
      const dz0 = Math.sin(phi) * ring
      const dx = dx0 * c2 - dz0 * s2
      const dz = dx0 * s2 + dz0 * c2
      if (cloud > 0) {
        const lift = 0.26 + 0.34 * roll2
        // Nicht alle genau nach unten: Jedes ist etwas zur Seite gedreht.
        const aside = (roll - 0.5) * 1.7
        const flatter = dy * 0.75 + 0.25
        const tx = dx * flatter + dx * lift - dz0 * aside + (ring < 0.35 ? c2 * 0.6 : 0)
        const ty = -(ring * ring) * 0.72 + dy * lift + Math.max(0, dy) ** 3 * 0.6
        const tz = dz * flatter + dz * lift + dx0 * aside + (ring < 0.35 ? s2 * 0.6 : 0)
        const a = Math.hypot(ax, ay, az) || 1
        const b = Math.hypot(tx, ty, tz) || 1
        ax = lerp(ax / a, tx / b, cloud)
        ay = lerp(ay / a, ty / b, cloud)
        az = lerp(az / a, tz / b, cloud)
        bx = lerp(bx, middle[0] + dx * tuftSize * around, loose)
        by = lerp(by, middle[1] + (dy * 0.78 * around - 0.32 * (0.72 - around)) * tuftSize, loose)
        bz = lerp(bz, middle[2] + dz * tuftSize * around, loose)
        fx = lerp(fx, dx + (roll - 0.5) * 0.5, cloud)
        fy = lerp(fy, dy + 0.25 + (roll2 - 0.5) * 0.4, cloud)
        fz = lerp(fz, dz + (roll - 0.5) * 0.3, cloud)
      }
      leafSpot[at] = bx
      leafSpot[at + 1] = by
      leafSpot[at + 2] = bz
      leafSpot[at + 3] = size * there * g
      if (there * g > 0) top = Math.max(top, by + size * Math.max(0, ay / (Math.hypot(ax, ay, az) || 1)))

      const a = 127 / (Math.hypot(ax, ay, az) || 1)
      ax *= a
      ay *= a
      az *= a
      const d = (fx * ax + fy * ay + fz * az) / (127 * 127)
      fx -= ax * d
      fy -= ay * d
      fz -= az * d
      const f = 127 / (Math.hypot(fx, fy, fz) || 1)
      const lx = lerp(LIGHT[0], dx * 0.62 + bulge[0] * 0.5, cloud)
      const ly = lerp(LIGHT[1], dy * 0.62 + bulge[1] * 0.5, cloud)
      const lz = lerp(LIGHT[2], dz * 0.62 + bulge[2] * 0.5, cloud)
      const l = 127 / (Math.hypot(lx, ly, lz) || 1)
      const t = at * 3
      leafTurn[t] = ax
      leafTurn[t + 1] = ay
      leafTurn[t + 2] = az
      leafTurn[t + 3] = lerp(0.34, 0.2, cloud) * (0.7 + 0.6 * roll2) * 127
      leafTurn[t + 4] = fx * f
      leafTurn[t + 5] = fy * f
      leafTurn[t + 6] = fz * f
      leafTurn[t + 7] = (roll2 * 2 - 1) * 127
      leafTurn[t + 8] = lx * l
      leafTurn[t + 9] = ly * l
      leafTurn[t + 10] = lz * l
      // Nur die Blätter des neuesten Triebs entfalten sich, eins nach dem anderen. Die beiden des Keims gab es schon.
      leafTurn[t + 11] = k > standing && !(pair && j < 2) ? (j / Math.max(3, Math.ceil(many))) * 100 + 1 : -127
      leafLook[at] = young * 255
      leafLook[at + 1] = clamp01(0.25 + 0.4 * height + 0.35 * dy) * 255
      leafLook[at + 2] = lerp(0.52, 0.6, roll) * lerp(pair && j < 2 ? 1.45 : 1, 1, smooth(0, 1, n)) * 255
      leafLook[at + 3] = dice(k * 32 + j, 13) * 255
    }
  }

  // Jede Blüte sitzt an einem Trieb: bei jungen Pflanzen auf einem kurzen Stiel, später außen auf seinem Büschel.
  const bloomSpot = new Float32Array(blooms * 4)
  const bloomTurn = new Int8Array(blooms * 4)
  let bloom: Vec | null = null
  let bloomSide: Vec = [0, 0, 0]
  const bloomSize = 0.021 + 0.037 / (n + 1) ** 0.42
  for (let b = 0; b < blooms; b++) {
    const spot = BLOSSOMS[b]
    // Kommen am Anfang sehr viele Bestwerte auf einmal, gibt es den vorgesehenen Trieb vielleicht noch nicht.
    const { limb, tip, middle, bulge } = tufts[(spot.shoot - 1) % shoots]
    const out = flat(spot.turn)
    const outward = unit([bulge[0] * 0.5 + out[0] * 0.6, lerp(0.15, 0.7, spot.lift), bulge[2] * 0.5 + out[2] * 0.6])
    const stalk = b === 0 ? 0.066 : 0.07 + 0.03 * dice(b, 74)
    const stem = unit(b === 0 ? [0.16, 1, 0.12] : [out[0] * 0.75, 0.95, out[2] * 0.3 + 0.32])
    const at = [0, 1, 2].map((i) =>
      lerp(tip[i] + stem[i] * stalk, middle[i] + outward[i] * (i === 1 ? 0.8 : 1) * (tuftSize * around + leafSize * 0.42), cloud),
    ) as Vec
    const face = unit([out[0] * 0.55, 0.42, out[2] * 0.7 + (out[2] > -0.2 ? 0.7 : 0)])
    const g = clamp01(records - b)
    if (shoots < 34) {
      const size = 0.0021 * (g > 0 ? 1 : 0)
      // Vor dem Wachsen ist der Stiel noch ein Punkt am Zweig.
      const mid: Vec = [lerp(tip[0], at[0], 0.5), lerp(tip[1], at[1], 0.5) + stalk * 0.1, lerp(tip[2], at[2], 0.5)]
      const end = sub(at, mul(face, bloomSize * 0.15))
      wood.tube(g > 0 ? [tip, mid, end] : [tip, tip, tip], 4, () => size, 9, b >= settled ? 127 : 0)
    }
    bloomSpot.set([...at, bloomSize * (0.86 + 0.28 * dice(b, 76)) * g], b * 4)
    bloomTurn.set([face[0] * 127, face[1] * 127, face[2] * 127, dice(b, 77) * 127], b * 4)
    if (g > 0) top = Math.max(top, at[1] + bloomSize)
    bloom = at
    bloomSide = mul(add(mul(out, 0.5), mul(clouds[limb].way, limb === 0 ? 0 : 0.4)), cloud)
  }

  return {
    woodSpot: new Float32Array(wood.spot),
    woodNormal: new Int8Array(wood.normal),
    woodSkin: new Float32Array(wood.skin),
    woodIndex: new Uint32Array(wood.index),
    leafSpot,
    leafTurn,
    leafLook,
    padSpot,
    bloomSpot,
    bloomTurn,
    newest,
    newestSide,
    bloom,
    bloomSide,
    top,
  }
}

/** Lässt die Blätter weg, die weder vorher noch nachher eine Größe haben. */
function trimmed(form: Form, before: Tree['before']) {
  const { leafSpot, leafTurn, leafLook } = form
  let to = 0
  for (let from = 0; from < leafSpot.length; from += 4) {
    if (leafSpot[from + 3] === 0 && (!before || before.leafSpot[from + 3] === 0)) continue
    leafSpot.copyWithin(to, from, from + 4)
    before?.leafSpot.copyWithin(to, from, from + 4)
    leafLook.copyWithin(to, from, from + 4)
    leafTurn.copyWithin(to * 3, from * 3, from * 3 + 12)
    to += 4
  }
  form.leafSpot = leafSpot.subarray(0, to)
  form.leafLook = leafLook.subarray(0, to)
  form.leafTurn = leafTurn.subarray(0, to * 3)
  if (before) before.leafSpot = before.leafSpot.subarray(0, to)
}

/** Der Baum in dieser Größe. Mit `from` kommt dazu, wie er davor aussah, damit er von dort aus wachsen kann. */
export function growTree(size: Size, from?: Size): Tree {
  const n = Math.max(0, Math.min(MOST_SHOOTS, size.shoots))
  const r = n === 0 ? 0 : Math.max(0, Math.min(MOST_BLOSSOMS, Math.floor(size.blooms)))
  const shoots = Math.max(1, Math.ceil(n))
  const standing = from ? Math.ceil(from.shoots) : shoots - 1
  const { newest, newestSide, bloom, bloomSide, top, ...form } = shape(n, r, shoots, r, standing, from ? Math.min(r, from.blooms) : r)
  let before: Tree['before'] = null
  let topBefore = top
  if (from) {
    const was = shape(Math.max(0, Math.min(n, from.shoots)), Math.max(0, Math.min(r, from.blooms)), shoots, r)
    topBefore = was.top
    before = { woodSpot: was.woodSpot, leafSpot: was.leafSpot, padSpot: was.padSpot, bloomSpot: was.bloomSpot }
  }
  trimmed(form, before)
  return { shoots: n, blooms: r, shootsBefore: from ? Math.min(n, from.shoots) : n, form, before, newest, newestSide, bloom, bloomSide, top, topBefore }
}
