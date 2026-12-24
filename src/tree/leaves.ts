// Das Laub: wo jedes Blatt sitzt und wohin es zeigt. Bei der jungen Pflanze stehen wenige große Blätter
// wechselnd am Zweig, flach im Licht. Mit den Jahren wird aus jedem Trieb eine kleine Rosette, und die
// Rosetten eines Asts fügen sich zu einer flach gewölbten Wolke. Jedes Blatt behält dabei seinen Platz im
// Kreis um den Zweig, so dreht sich beim Übergang keines um.

import { clamp01, cross, lerp, unit, type Vec } from '../body/math.ts'
import { dice } from './plan.ts'
import { curveAt, smooth, type Curve } from './wood.ts'

/** So viele Blätter hat ein Trieb höchstens. */
export const LEAVES = 26
/** Blätter richten sich nach dem Licht. Es kommt von links vorn oben. */
const LIGHT = unit([-0.3, 0.72, 0.62])

/**
 * Der Platz jedes Blatts in der Rosette: Richtung um den Zweig in Grad (0 = weiter in seiner Richtung) und Höhe,
 * 1 = ganz oben. Zuerst der Kranz außen, dann die Lagen darüber, darunter und dazwischen. So ist die Rosette
 * bei jeder Zahl von Blättern rund.
 */
const PLACES: [turn: number, up: number][] = [
  [0, -0.02], [58, 0], [-58, 0], [118, 0.02], [-118, 0.02], [180, 0],
  [28, 0.5], [-62, 0.52], [118, 0.5], [-150, 0.52], [20, 0.88],
  [-20, 0.72], [95, 0.74], [-140, 0.72],
  [30, -0.26], [-30, -0.26], [92, -0.26], [-92, -0.26], [150, -0.26], [-150, -0.26],
  [76, 0.27], [-18, 0.29], [-106, 0.27], [166, 0.29],
  [-85, 0.8], [160, 0.8],
]
const RING = PLACES.map(([, up]) => Math.sqrt(1 - up * up))

/** Ein Trieb, wie ihn das Laub braucht */
export interface Tuft {
  /** Sein Zweig. Der erste Trieb eines Asts hat keinen eigenen, er sitzt an dessen Ende. */
  twig: Curve | null
  /** Anfang und Ende des Stücks, an dem die Blätter sitzen */
  from: Vec
  tip: Vec
  along: Vec
  /** Mitte seines Büschels in der Wolke */
  middle: Vec
  /** Wie die Wolke an dieser Stelle gewölbt ist und wie weit oben in ihr er sitzt, 0 bis 1 */
  bulge: Vec
  high: number
  /** Wie weit er ausgewachsen ist, 0 bis 1 */
  g: number
}

export interface Foliage {
  /** 0 = einzelne Blätter an Zweigen, 1 = Büschel, die sich zu Wolken fügen */
  cloud: number
  /** Halbmesser eines Büschels, Abstand der Blätter von dessen Mitte im Verhältnis dazu, Länge eines Blatts */
  tuftSize: number
  around: number
  leafSize: number
  /** So viele Blätter hat jeder Trieb, auch angebrochene */
  many: number
}

export function foliageOf(n: number): Foliage {
  const cloud = smooth(5, 18, n)
  const grown = Math.log(Math.max(1, n / 4.5))
  return {
    cloud,
    tuftSize: (0.044 + 0.122 / (n + 1) ** 0.3) * smooth(0, 6, n) * (1 + (n / 700) ** 2) ** -0.12,
    around: lerp(0.14, 0.62, smooth(10, 120, n)),
    leafSize: 0.175 * (n + 0.35) ** -0.215 * lerp(1, 0.8, smooth(2, 13, n)) * lerp(1, 0.9, smooth(60, 200, n)),
    many: Math.min(LEAVES, 3 + 1.2 * grown + 2.9 * grown * grown, LEAVES * Math.sqrt(480 / n)),
  }
}

/** `standing` = so viele Triebe gab es schon, die Blätter der übrigen entfalten sich beim Wachsen. `cap` = höchstens so viele Blätter je Trieb */
export function growLeaves(n: number, tufts: Tuft[], standing: number, { cloud, tuftSize, around, leafSize, many }: Foliage, cap: number) {
  const shoots = tufts.length
  const leafSpot = new Float32Array(shoots * LEAVES * 4)
  const leafTurn = new Int8Array(shoots * LEAVES * 12)
  const leafLook = new Uint8Array(shoots * LEAVES * 4)
  const loose = cloud ** 1.5
  const birth = smooth(0, 1, n)
  /** Solange eine Wolke nur wenige Büschel hat, ist jedes für sich gewölbt: oben hell, unten dunkel. */
  const alone = smooth(220, 30, n)
  let top = 0

  const last = Math.max(3, cap)
  for (let k = 1; k <= shoots; k++) {
    const { twig, from, tip, along, middle, bulge, high, g } = tufts[k - 1]
    /** 1 = der neueste, danach verliert es sich allmählich */
    const young = Math.exp(-0.85 * Math.max(0, n - k))
    const pair = k === 1
    const level = Math.hypot(along[0], along[2])
    // Die Richtung des Zweigs von oben gesehen und quer dazu
    const hx = level > 0.001 ? along[0] / level : 1
    const hz = level > 0.001 ? along[2] / level : 0
    // So stehen die Blätter eines Zweigs flach im Licht, statt sich gegenseitig zu verdecken.
    const across: Vec = pair ? [0.97, 0, -0.2] : unit([...cross(LIGHT, along)].map((v, i) => v + [hz, 0, -hx][i] * 0.25) as Vec)
    const twist = (dice(k, 3) - 0.5) * 1.1

    for (let j = 0; j < last; j++) {
      const there = pair && j === 2 ? smooth(4, 7, n) : clamp01(many - j)
      const at = ((k - 1) * LEAVES + j) * 4
      const roll = dice(k * 32 + j, 11)
      const roll2 = dice(k * 32 + j, 12)

      // Junge Triebe: Die Blätter sitzen einzeln und wechselnd am Zweig.
      const hand = j % 2 === 1 ? 1 : -1
      let ax: number, ay: number, az: number
      let back = 0
      // Das neueste Laub ist etwas größer, damit man es auch im alten Baum findet.
      let size = leafSize * (0.86 + 0.28 * roll) * (1 + 0.2 * cloud * young)
      if (pair && j < 2) {
        const s = j === 0 ? -1 : 1
        ax = across[0] * s
        ay = lerp(1.25, j === 0 ? 0.95 : 0.7, birth)
        az = across[2] * s + 0.12
        size = leafSize * (j === 0 ? 1.0 : 0.88) * lerp(0.26, 1, birth) * lerp(1, 0.88, cloud)
      } else if (j === 0) {
        ax = along[0]
        ay = along[1] * 0.75 + 0.12
        az = along[2]
      } else {
        back = 0.24 * j + 0.06
        // Wechselnd links und rechts, nach unten hin immer weiter abgespreizt
        const spread = 0.85 + 0.1 * Math.min(6, j) + (roll2 - 0.5) * 0.25
        const ahead = Math.cos(spread)
        const wide = Math.sin(spread) * hand
        ax = along[0] * ahead + across[0] * wide
        ay = along[1] * ahead + across[1] * wide + 0.16
        az = along[2] * ahead + across[2] * wide
        size *= 1 - 0.05 * Math.min(4, j)
      }
      const reach = twig ? Math.min(1, back) : back * 0.4
      let [bx, by, bz] = twig && loose < 1 ? curveAt(twig, 1 - reach) : [lerp(tip[0], from[0], reach), lerp(tip[1], from[1], reach), lerp(tip[2], from[2], reach)]
      let fx = LIGHT[0] + ax * -0.1
      let fy = LIGHT[1] + 0.2
      let fz = LIGHT[2]

      // Ältere Triebe: Die Blätter liegen rund um das Büschel und zeigen nach außen, unten hängen sie etwas.
      const up = PLACES[j][1]
      const phi = (PLACES[j][0] * Math.PI) / 180 + twist + (roll - 0.5) * 0.5
      const c = Math.cos(phi) * RING[j]
      const s = Math.sin(phi) * RING[j]
      const dx = hx * c + hz * s
      const dz = hz * c - hx * s
      if (cloud > 0) {
        const tx = dx + bulge[0] * 0.55
        const ty = up * 0.62 - 0.2 + (roll2 - 0.5) * 0.44
        const tz = dz + bulge[2] * 0.55
        const a = Math.hypot(ax, ay, az) || 1
        const b = Math.hypot(tx, ty, tz) || 1
        ax = lerp(ax / a, tx / b, cloud)
        ay = lerp(ay / a, ty / b, cloud)
        az = lerp(az / a, tz / b, cloud)
        bx = lerp(bx, middle[0] + dx * tuftSize * around, loose)
        by = lerp(by, middle[1] + up * 0.7 * around * tuftSize, loose)
        bz = lerp(bz, middle[2] + dz * tuftSize * around, loose)
        fx = lerp(fx, dx * 0.7 + bulge[0] * 0.3 + (roll - 0.5) * 0.5, cloud)
        fy = lerp(fy, 0.8 + (roll2 - 0.5) * 0.3, cloud)
        fz = lerp(fz, dz * 0.7 + bulge[2] * 0.3 + (roll - 0.5) * 0.3, cloud)
      }
      const a = 1 / (Math.hypot(ax, ay, az) || 1)
      ax *= a
      ay *= a
      az *= a
      leafSpot[at] = bx
      leafSpot[at + 1] = by
      leafSpot[at + 2] = bz
      leafSpot[at + 3] = size * there * g
      if (there * g > 0) top = Math.max(top, by + size * Math.max(0, ay))

      const d = fx * ax + fy * ay + fz * az
      fx -= ax * d
      fy -= ay * d
      fz -= az * d
      const f = 127 / (Math.hypot(fx, fy, fz) || 1)
      const self = lerp(0.4, 0.8, alone)
      const lx = lerp(LIGHT[0], dx * self + bulge[0], cloud)
      const ly = lerp(LIGHT[1], up * self + bulge[1], cloud)
      const lz = lerp(LIGHT[2], dz * self + bulge[2], cloud)
      const l = 127 / (Math.hypot(lx, ly, lz) || 1)
      const t = at * 3
      leafTurn[t] = ax * 127
      leafTurn[t + 1] = ay * 127
      leafTurn[t + 2] = az * 127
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
      // Wie viele Triebe seitdem kamen: Danach richtet sich, wie frisch das Grün ist.
      leafLook[at] = Math.min(255, shoots - k)
      leafLook[at + 1] = clamp01(lerp(high, up * 0.5 + 0.5, lerp(0.45, 0.72, alone))) * 255
      leafLook[at + 2] = lerp(0.52, 0.6, roll) * lerp(1, 1.12, cloud) * lerp(pair && j < 2 ? 1.45 : 1, 1, birth) * 255
      leafLook[at + 3] = dice(k * 32 + j, 13) * 255
    }
  }
  return { leafSpot, leafTurn, leafLook, top }
}
