// Schale, Moos und Brett unter dem Baum. Die Schale ist flach und hat vier kleine Füße, wie es sich für
// einen Bonsai gehört. Alle Maße gelten für die ausgewachsene Schale (1 breit), die Szene verkleinert sie
// für junge Pflanzen. y = 0 ist die Oberseite des Bretts.

import { unit, type Vec } from '../body/math.ts'
import { dice } from './plan.ts'

/** Die Erde: Höhe am Rand, Wölbung in der Mitte, halbe Breite */
export const SOIL = { y: 0.142, dome: 0.085, wide: 0.47, deep: 0.3 }
/** Dicke des Bretts und seine halbe Breite und Tiefe */
export const BOARD = { high: 0.05, slab: 0.021, wide: 0.63, deep: 0.36 }

export const POT_KIND = 0
export const BOARD_KIND = 1
export const SOIL_KIND = 2

export interface Vessel {
  /** Je Punkt: Ort (3), Senkrechte (3), was es ist */
  points: Float32Array
  index: Uint16Array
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

/** Querschnitt der Schale: wie weit innerhalb des Rands, wie hoch. Von unten außen herum bis nach innen. */
const POT: [number, number][] = [
  [-0.2, 0.022], [-0.098, 0.022], [-0.09, 0.0235], [-0.085, 0.028], [-0.078, 0.036], [-0.064, 0.056], [-0.051, 0.078], [-0.041, 0.1],
  [-0.034, 0.12], [-0.031, 0.131], [-0.0285, 0.135], [-0.006, 0.137], [-0.001, 0.139], [0, 0.144], [0, 0.158], [-0.002, 0.164], [-0.007, 0.167],
  [-0.017, 0.167], [-0.022, 0.165], [-0.024, 0.16], [-0.025, 0.13],
]
const FOOT: [number, number][] = [[-0.012, 0], [-0.005, 0.0015], [0, 0.007], [0.004, 0.026]]
const SLAB: [number, number][] = [
  [-0.3, -0.021], [-0.003, -0.021], [0, -0.019], [0, -0.004], [-0.0015, -0.001], [-0.004, 0], [-0.012, 0],
]
/** Zwei Leisten tragen das Brett, dadurch schwebt es ein Stück über dem Tisch. */
const RAIL: [number, number][] = [[-0.004, -0.05], [0, -0.048], [0, -0.02]]

export function vessel(): Vessel {
  const points: number[] = []
  const index: number[] = []

  const ringed = (
    profile: [number, number][],
    { wide, deep, square, x = 0, z = 0, sides, kind }: { wide: number; deep: number; square: number; x?: number; z?: number; sides: number; kind: number },
  ) => {
    const first = points.length / 7
    profile.forEach(([out, y], i) => {
      const a = profile[Math.max(0, i - 1)]
      const b = profile[Math.min(profile.length - 1, i + 1)]
      const slope = unit([b[1] - a[1], a[0] - b[0], 0])
      for (let k = 0; k < sides; k++) {
        const r = rim((k / sides) * 2 * Math.PI, wide, deep, square)
        points.push(x + r.x + r.nx * out, y, z + r.z + r.nz * out, r.nx * slope[0], slope[1], r.nz * slope[0], kind)
        if (i === profile.length - 1) continue
        const p = first + i * sides + k
        const q = first + i * sides + ((k + 1) % sides)
        index.push(p, p + sides, q, q, p + sides, q + sides)
      }
    })
    return points.length / 7 - sides
  }

  ringed(POT, { wide: 0.5, deep: 0.33, square: 3.4, sides: 88, kind: POT_KIND })
  for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]])
    ringed(FOOT, { wide: 0.075, deep: 0.04, square: 3, x: x * 0.29, z: z * 0.185, sides: 20, kind: POT_KIND })

  for (const x of [-1, 1]) ringed(RAIL, { wide: 0.028, deep: 0.35, square: 16, x: x * 0.45, sides: 24, kind: BOARD_KIND })
  const edge = ringed(SLAB, { ...BOARD, square: 34, sides: 72, kind: BOARD_KIND })
  const middle = points.length / 7
  points.push(0, 0, 0, 0, 1, 0, BOARD_KIND)
  for (let k = 0; k < 72; k++) index.push(edge + k, middle, edge + ((k + 1) % 72))

  // Erde mit Moos: ein flacher Hügel mit Unebenheiten
  const rings = 24
  const sides = 72
  const first = points.length / 7
  const place = (i: number, k: number): Vec => {
    const t = i / rings
    const r = rim((k / sides) * 2 * Math.PI, SOIL.wide, SOIL.deep, 2 + 1.4 * t)
    return [r.x * t, 0, r.z * t]
  }
  const highAt = (x: number, z: number) => {
    const t = Math.min(1, Math.hypot(x / SOIL.wide, z / SOIL.deep))
    const near = 1 - Math.min(1, Math.hypot(x, z) / 0.07)
    return SOIL.y + SOIL.dome * (1 - t * t) + ((bumps(x * 11, z * 11) - 0.45) * 0.03 + (bumps(x * 27, z * 27) - 0.5) * 0.007) * (1 - near) * (1 - t ** 6)
  }
  for (let i = 0; i <= rings; i++)
    for (let k = 0; k < sides; k++) {
      const [x, , z] = place(i, k)
      const d = 0.006
      const n = unit([highAt(x - d, z) - highAt(x + d, z), 2 * d, highAt(x, z - d) - highAt(x, z + d)])
      points.push(x, highAt(x, z), z, ...n, SOIL_KIND)
      if (i === rings) continue
      const p = first + i * sides + k
      const q = first + i * sides + ((k + 1) % sides)
      index.push(p, q, p + sides, q, q + sides, p + sides)
    }
  return { points: new Float32Array(points), index: new Uint16Array(index) }
}

/** Weiches Rauschen für die Moospolster */
function bumps(x: number, z: number) {
  const i = Math.floor(x)
  const j = Math.floor(z)
  const s = (t: number) => t * t * (3 - 2 * t)
  const u = s(x - i)
  const v = s(z - j)
  const at = (a: number, b: number) => dice(a + 500, b + 900)
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
}
