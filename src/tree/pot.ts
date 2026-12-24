// Schale, Moos, Brett und der Schnee darauf. Die Schale ist flach, ihre Füße stehen wie kleine Wolken unter den
// Ecken, wie es sich für einen Bonsai gehört. Alle Maße gelten für die ausgewachsene Schale (1 breit), die Szene
// verkleinert sie für junge Pflanzen. y = 0 ist die Oberseite des Bretts. Farben und Oberfläche stehen in
// src/tree/ceramics.ts.

import { clamp01, cross, lerp, sub, unit, type Vec } from '../body/math.ts'
import { dice } from './plan.ts'

/** Die Erde: Höhe am Rand, Wölbung in der Mitte, halbe Breite */
export const SOIL = { y: 0.142, dome: 0.085, wide: 0.47, deep: 0.3 }
/** Dicke des Bretts und seine halbe Breite und Tiefe */
export const BOARD = { high: 0.05, slab: 0.021, wide: 0.6, deep: 0.33 }
/** Halbe Breite und Tiefe am Rand der Schale und wie eckig sie ist */
const RIM = { wide: 0.5, deep: 0.33, square: 3.4 }

export const POT_KIND = 0
export const BOARD_KIND = 1
export const SOIL_KIND = 2
/** Schnee auf Moos und Schalenrand, Schnee auf dem Brett */
export const SNOW_KIND = 3
export const BOARD_SNOW_KIND = 4
/** Die kleine Pflanze neben dem Brett (src/tree/guests.ts): Schälchen, Moos darin, Gras */
export const CUP_KIND = 5
export const CUP_MOSS_KIND = 6
export const GRASS_KIND = 7

export interface Vessel {
  /** Je Punkt: Ort (3), Senkrechte (3), was es ist */
  points: Float32Array
  index: Uint16Array
  /** Wo jeder Teil in `index` steht: erste Ecke und wie viele */
  parts: Record<'clay' | 'board' | 'moss' | 'snow', [number, number]>
}

/** Ein Punkt auf einem Rechteck mit weich gerundeten Ecken. Je größer `square`, desto eckiger. */
function rim(angle: number, wide: number, deep: number, square: number): { x: number; z: number; nx: number; nz: number } {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const n = unit([
    (Math.sign(c) * Math.abs(c) ** (2 - 2 / square)) / wide,
    0,
    (Math.sign(s) * Math.abs(s) ** (2 - 2 / square)) / deep,
  ])
  return {
    x: wide * Math.sign(c) * Math.abs(c) ** (2 / square),
    z: deep * Math.sign(s) * Math.abs(s) ** (2 / square),
    nx: n[0],
    nz: n[2],
  }
}

/** Querschnitt der Schale: wie weit außerhalb des Rands, wie hoch. Von unten außen herum bis nach innen. */
const POT: [number, number][] = [
  [-0.079, 0.0285], [-0.0745, 0.034], [-0.0665, 0.046], [-0.058, 0.06], [-0.0505, 0.075], [-0.0445, 0.09], [-0.0405, 0.104],
  // Ein schmaler Wulst läuft um die Schale.
  [-0.0375, 0.1085], [-0.0345, 0.1115], [-0.0345, 0.1155], [-0.0375, 0.1185], [-0.0385, 0.1215],
  [-0.0355, 0.131], [-0.0285, 0.139], [-0.0165, 0.1435], [-0.0045, 0.1455], [-0.0008, 0.1475],
  // Die Lippe
  [0.0012, 0.1525], [0.0005, 0.1585], [-0.0028, 0.1635], [-0.0085, 0.1665], [-0.0155, 0.1672], [-0.0212, 0.1655], [-0.0248, 0.1615], [-0.0262, 0.155], [-0.0268, 0.13],
]
/** Unter der Schale: zwischen den Füßen geht es gleich nach innen, an den Füßen weiter hinunter bis aufs Brett. */
const UNDER: { open: [number, number]; foot: [number, number] }[] = [
  { open: [-0.16, 0.0265], foot: [-0.13, 0] },
  { open: [-0.092, 0.0255], foot: [-0.089, 0] },
  { open: [-0.0855, 0.0262], foot: [-0.0805, 0.0008] },
  { open: [-0.0825, 0.0272], foot: [-0.079, 0.006] },
  { open: [-0.0805, 0.028], foot: [-0.0815, 0.017] },
]
const SLAB: [number, number][] = [
  [-0.3, -0.021], [-0.004, -0.021], [-0.0008, -0.0185], [0, -0.0155], [0, -0.0055], [-0.0012, -0.0022], [-0.0045, 0], [-0.014, 0],
]
/** Zwei Leisten tragen das Brett, dadurch schwebt es ein Stück über dem Stein. */
const RAIL: [number, number][] = [[-0.004, -0.05], [0, -0.048], [0, -0.02]]

const smooth = (from: number, to: number, x: number) => {
  const t = clamp01((x - from) / (to - from))
  return t * t * (3 - 2 * t)
}

export function vessel(): Vessel {
  const points: number[] = []
  const index: number[] = []

  /** Legt ein Netz über Ringe aus gleich vielen Punkten. Die Senkrechten folgen aus den Nachbarn. */
  const sheet = (rings: number, sides: number, kind: number, at: (i: number, k: number) => Vec) => {
    const first = points.length / 7
    const spots = Array.from({ length: rings * sides }, (_, i) => at(Math.floor(i / sides), i % sides))
    for (let i = 0; i < rings; i++)
      for (let k = 0; k < sides; k++) {
        const pick = (a: number, b: number) => spots[Math.min(rings - 1, Math.max(0, a)) * sides + ((b + sides) % sides)]
        const n = unit(cross(sub(pick(i + 1, k), pick(i - 1, k)), sub(pick(i, k + 1), pick(i, k - 1))))
        points.push(...pick(i, k), ...n, kind)
        if (i === rings - 1) continue
        const p = first + i * sides + k
        const q = first + i * sides + ((k + 1) % sides)
        index.push(p, p + sides, q, q, p + sides, q + sides)
      }
    return first
  }
  const ringed = (
    profile: [number, number][],
    { wide, deep, square, x = 0, z = 0, sides, kind }: { wide: number; deep: number; square: number; x?: number; z?: number; sides: number; kind: number },
  ) =>
    sheet(profile.length, sides, kind, (i, k) => {
      const [out, y] = profile[i]
      const r = rim((k / sides) * 2 * Math.PI, wide, deep, square)
      return [x + r.x + r.nx * out, y, z + r.z + r.nz * out]
    })

  // Die Schale mit ihren Füßen
  const around = 112
  sheet(UNDER.length + POT.length, around, POT_KIND, (i, k) => {
    const r = rim((k / around) * 2 * Math.PI, RIM.wide, RIM.deep, RIM.square)
    let [out, y] = i < UNDER.length ? UNDER[i].open : POT[i - UNDER.length]
    if (i < UNDER.length) {
      const foot = Math.max(0, 1 - (1 - smooth(0.2, 0.275, Math.abs(r.x))) - (1 - smooth(0.115, 0.17, Math.abs(r.z))))
      out = lerp(out, UNDER[i].foot[0], foot)
      y = lerp(y, UNDER[i].foot[1], foot)
    }
    return [r.x + r.nx * out, y, r.z + r.nz * out]
  })

  const clay = index.length

  // Das Brett
  for (const x of [-1, 1]) ringed(RAIL, { wide: 0.028, deep: 0.31, square: 16, x: x * 0.45, sides: 24, kind: BOARD_KIND })
  const slab = ringed(SLAB, { ...BOARD, square: 26, sides: 72, kind: BOARD_KIND })
  const edge = slab + (SLAB.length - 1) * 72
  const middle = points.length / 7
  points.push(0, 0, 0, 0, 1, 0, BOARD_KIND)
  for (let k = 0; k < 72; k++) index.push(edge + k, middle, edge + ((k + 1) % 72))
  const solid = index.length

  // Die Erde mit dem Moos. Seine Polster hebt erst das Zeichenprogramm heraus.
  const rings = 27
  const sides = 80
  const first = points.length / 7
  for (let i = 0; i <= rings; i++)
    for (let k = 0; k < sides; k++) {
      const t = i / rings
      const r = rim((k / sides) * 2 * Math.PI, SOIL.wide, SOIL.deep, 2 + 1.4 * t)
      const x = r.x * t
      const z = r.z * t
      const d = 0.006
      const n = unit([soilAt(x - d, z) - soilAt(x + d, z), 2 * d, soilAt(x, z - d) - soilAt(x, z + d)])
      points.push(x, soilAt(x, z), z, ...n, SOIL_KIND)
      if (i === rings) continue
      const p = first + i * sides + k
      const q = first + i * sides + ((k + 1) % sides)
      index.push(p, q, p + sides, q, q + sides, p + sides)
    }
  const bare = index.length

  snowfall(sheet)
  const parts: Vessel['parts'] = { clay: [0, clay], board: [clay, solid - clay], moss: [solid, bare - solid], snow: [bare, index.length - bare] }
  return { points: new Float32Array(points), index: new Uint16Array(index), parts }
}

/** Dieselbe Form wie `rim`, aber der Punkt, den man von der Mitte aus in dieser Richtung sieht */
function seen(angle: number, wide: number, deep: number, square: number) {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const far = (Math.abs(c / wide) ** square + Math.abs(s / deep) ** square) ** (-1 / square)
  const [x, z] = [c * far, s * far]
  const n = unit([(Math.sign(c) * Math.abs(x / wide) ** (square - 1)) / wide, 0, (Math.sign(s) * Math.abs(z / deep) ** (square - 1)) / deep])
  return { x, z, nx: n[0], nz: n[2] }
}

/** Richtungen, in denen die Punkte rund um das Brett gleich weit auseinanderliegen */
function evenly(sides: number) {
  const steps = 2880
  const at = (i: number) => seen((i / steps) * 2 * Math.PI, BOARD.wide, BOARD.deep, 14)
  const way = [0]
  for (let i = 1; i <= steps; i++) way.push(way[i - 1] + Math.hypot(at(i).x - at(i - 1).x, at(i).z - at(i - 1).z))
  return Array.from({ length: sides }, (_, k) => (way.findIndex((w) => w >= (k / sides) * way[steps]) / steps) * 2 * Math.PI)
}

/** Der Weg des Schnees über den Rand der Schale, von innen nach außen hinunter: wie weit außerhalb, wie hoch */
const LIP: [number, number][] = [[-0.048, 0.159], [-0.03, 0.1665], [-0.0155, 0.1685], [-0.004, 0.166], [0.0018, 0.1585], [0.0022, 0.149], [0.0016, 0.137]]
/** Sein Querschnitt dort: wie weit auf diesem Weg (1 = an seinem Ende) und wie dick */
const DRAPE: [number, number][] = [[0, 0.042], [0.2, 0.0345], [0.4, 0.0285], [0.58, 0.0232], [0.74, 0.0172], [0.88, 0.0112], [0.975, 0.0045], [0.985, -0.003]]

/** Querschnitt des Schnees auf dem Brett, von außen nach innen: wie weit außen (0 bis 1), wie hoch */
const BANK: [number, number][] = [[0.985, -0.42], [1, 0.12], [0.965, 0.58], [0.86, 0.88], [0.7, 0.99], [0.5, 1], [0.3, 0.97], [0.12, 0.76], [0.03, 0.36], [0, -0.3]]

/**
 * Wo Schalenrand und Brett frei von Schnee sind, von Hand gesetzt: Mitte auf dem Weg rund um das Brett (0 = rechts,
 * 0,25 = vorn, 0,5 = links) und halbe Länge in Schalenbreiten. Dazwischen liegt er geschlossen und endet rund.
 */
type Free = [at: number, half: number]
const RIM_FREE: Free[] = [[0.172, 0.05], [0.62, 0.14], [0.95, 0.05]]
const BOARD_FREE: Free[] = [[0.31, 0.08], [0.118, 0.07], [0.7, 0.22], [0.9, 0.08]]
const ROUND = 3.72
/** 0 = frei, 1 = mindestens `soft` von der nächsten freien Stelle entfernt */
const covered = (free: Free[], way: number, soft: number) =>
  Math.min(...free.map(([at, half]) => clamp01((Math.min(Math.abs(way - at), 1 - Math.abs(way - at)) * ROUND - half) / soft)))

/**
 * Frischer Schnee, eine Handbreit hoch: Er füllt die Schale, quillt über ihren Rand und liegt auf dem Brett, wo die
 * Schale ihn nicht abhält. Rund um den Stamm ist er getaut, das rechnet erst das Zeichenprogramm (`uMelt`).
 */
function snowfall(sheet: (rings: number, sides: number, kind: number, at: (i: number, k: number) => Vec) => number) {
  const sides = 120
  const turns = evenly(sides)
  const inner = 12
  const rings = inner + DRAPE.length
  // Von außen nach innen, damit die Oberseite nach oben zeigt
  sheet(rings, sides, SNOW_KIND, (from, k) => {
    const i = rings - 1 - from
    const a = turns[k]
    const edge = seen(a, RIM.wide, RIM.deep, RIM.square)
    // Wie weit er über den Rand reicht: an den freien Stellen bis auf dessen Kante, sonst hängt er mal mehr, mal weniger darüber.
    const free = smooth(0, 1, covered(RIM_FREE, k / sides, 0.22))
    const reach = lerp(0.25, 0.6 + 0.36 * smooth(0.2, 0.85, bumps(edge.x * 5.5 + 31, edge.z * 7 + 12)), free) + 0.09 * (bumps(edge.x * 13 + 7, edge.z * 13 + 3) - 0.5)
    const over = (j: number): Vec => {
      const [far, thick] = DRAPE[j]
      const at = far * reach * (LIP.length - 1)
      const p = Math.min(LIP.length - 2, Math.floor(at))
      const [a0, a1] = [LIP[p], LIP[p + 1]]
      const long = Math.hypot(a1[0] - a0[0], a1[1] - a0[1])
      const out = lerp(a0[0], a1[0], at - p) - ((a1[1] - a0[1]) / long) * thick
      return [edge.x + edge.nx * out, lerp(a0[1], a1[1], at - p) + ((a1[0] - a0[0]) / long) * thick, edge.z + edge.nz * out]
    }
    if (i >= inner) return over(i - inner)
    const last = over(0)
    const t = 0.04 + 0.96 * (i / inner)
    const r = seen(a, SOIL.wide, SOIL.deep, 2 + 1.4 * t)
    const x = lerp(r.x * t, last[0], t ** 6)
    const z = lerp(r.z * t, last[2], t ** 6)
    const high = SOIL.y + SOIL.dome * (1 - t ** 3) + 0.042 + (bumps(x * 5.5 + 20, z * 6.5) - 0.5) * 0.042 + (bumps(x * 14 + 40, z * 14) - 0.5) * 0.009
    return [x, lerp(high, last[1], smooth(0.5, 1, t)), z]
  })

  // Auf dem Brett liegt er rund um die Schale, dicht an ihr bleibt es trocken.
  const steps = 176
  const ways = evenly(steps)
  sheet(BANK.length, steps, BOARD_SNOW_KIND, (i, k) => {
    const pot = seen(ways[k], RIM.wide, RIM.deep, RIM.square)
    const board = seen(ways[k], BOARD.wide, BOARD.deep, 14)
    const near = -0.056 + 0.052 * bumps(pot.x * 6 + 60, pot.z * 6 + 11)
    const past = 0.001 + 0.007 * bumps(board.x * 5 + 80, board.z * 5 + 31)
    const from: Vec = [pot.x + pot.nx * near, 0, pot.z + pot.nz * near]
    const to: Vec = [board.x + board.nx * past, 0, board.z + board.nz * past]
    const wide = Math.hypot(to[0] - from[0], to[2] - from[2])
    // Zu einer freien Stelle hin läuft er rund zu, wie ein Kissen.
    const left = covered(BOARD_FREE, k / steps, Math.max(0.09, wide * 0.8))
    const full = Math.sqrt(1 - (1 - left) ** 2)
    const [t, up] = BANK[i]
    const across = 0.5 + (t - 0.5) * full
    const x = lerp(from[0], to[0], across)
    const z = lerp(from[2], to[2], across)
    return [x, up * (0.021 + 0.013 * bumps(x * 9 + 5, z * 9 + 70)) * full ** 0.7 - (1 - full) ** 4 * 0.012, z]
  })
}

/** Wie hoch die Erde an dieser Stelle liegt. Die Wurzeln folgen ihr. */
export function soilAt(x: number, z: number) {
  const t = Math.min(1, Math.hypot(x / SOIL.wide, z / SOIL.deep))
  const near = 1 - Math.min(1, Math.hypot(x, z) / 0.07)
  return SOIL.y + SOIL.dome * (1 - t * t) + ((bumps(x * 11, z * 11) - 0.45) * 0.03 + (bumps(x * 27, z * 27) - 0.5) * 0.007) * (1 - near) * (1 - t ** 6)
}

/** Weiches Rauschen für Moos und Schnee */
function bumps(x: number, z: number) {
  const i = Math.floor(x)
  const j = Math.floor(z)
  const s = (t: number) => t * t * (3 - 2 * t)
  const u = s(x - i)
  const v = s(z - j)
  const at = (a: number, b: number) => dice(a + 500, b + 900)
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
}
