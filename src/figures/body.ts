// Der gezeichnete Mensch: ein Skelett mit festen Längen und darum die Körperformen.
//
// Eine Übung sagt nur, wo Hüfte, Hände und Füße sind und wie der Oberkörper geneigt ist (`Pose`).
// Ellenbogen und Knie ergeben sich daraus. Die Querschnitte in den Tabellen unten sind Maße in
// Zentimetern: Dort wird der Körper kräftiger oder schmaler.

import type { Muscle } from '../muscles'
import { tube, wobble, type Arc, type Chain, type Disc, type Pen, type ToneName } from './ink'
import {
  FORWARD,
  RIGHT,
  UP,
  across,
  add,
  bendTo,
  clamp,
  cos,
  cross,
  dot,
  ease,
  from,
  length,
  mix,
  mix3,
  sin,
  sub,
  times,
  unit,
  type V3,
} from './space'
import { LAYER, type Scene } from './scene'

/** Schultergelenke über den Hüftgelenken, entlang der Wirbelsäule */
export const TORSO = 47
export const UPPER = 29
/** Vom Ellenbogen bis zur Mitte der Faust */
export const FORE = 32
/** Vom Ellenbogen bis zum Handgelenk */
const WRIST = 27
export const THIGH = 43
export const SHIN = 42
/** Höhe des Fußgelenks über der Sohle */
export const ANKLE = 8
/** Hüfthöhe im geraden Stand */
export const STAND = ANKLE + SHIN + THIGH
/** Halber Abstand der Hüftgelenke und der Schultergelenke */
const HIP_SIDE = 9
const SHOULDER_SIDE = 17.5
/** Vom Hüftgelenk bis zur Sitzfläche */
export const SEAT = 10.5
/** Vom Rumpf bis zur Lehne oder Bank im Rücken */
export const BACK = 11

export interface Arm {
  /** Mitte der Faust, bei flacher Hand das Handgelenk */
  hand: V3
  /** Richtung, in die der Ellenbogen ausweicht */
  elbow: V3
  /** Achse des Griffs in der Faust. Ohne Angabe liegt er quer zur Figur. */
  grip?: V3
  /** Flache Hand in diese Richtung statt einer Faust */
  palm?: V3
  /** Der Arm liegt vor dem Körper: Er bleibt hell, auch auf der abgewandten Seite. */
  bright?: boolean
  layer?: number
  /** Eigene Ebene für den Ärmel, wenn der Unterarm hinter etwas liegt, die Schulter aber nicht */
  sleeve?: number
}

interface Leg {
  ankle: V3
  /** Richtung, in die das Knie zeigt. Ohne Angabe nach vorn. */
  knee?: V3
  /** Richtung der Fußspitze. Ohne Angabe nach vorn, der Fuß steht flach. */
  toe?: V3
  layer?: number
}

export interface Pose {
  /** Mitte zwischen den Hüftgelenken */
  hip: V3
  /** Neigung des Oberkörpers: 90 = aufrecht, kleiner = nach vorn, größer = zurückgelehnt */
  lean: number
  /** Krümmung der Wirbelsäule in Grad: + = rund, − = hohl */
  bend?: number
  /** Ab dieser Höhe über der Hüfte krümmt sich die Wirbelsäule, darunter bleibt sie gerade. */
  bendFrom?: number
  /** Kopf: + = Kinn zur Brust, − = in den Nacken */
  nod?: number
  /** Drehung der Schultern gegen die Hüfte */
  twist?: number
  /** Ein Arm für beide Seiten (gespiegelt) oder rechts und links einzeln */
  arms: Arm | [right: Arm, left: Arm]
  legs: Leg | [right: Leg, left: Leg]
  /** Liegt der ganze Körper anders im Raum: wohin er schaut und wo oben ist */
  axes?: { forward: V3; up: V3 }
  /** Die Oberschenkel liegen vor dem Bauch (tiefe Hocke, vorgebeugt). Sonst fällt das T-Shirt über die Hose. */
  lap?: boolean
}

type Row = readonly [s: number, off: number, deep: number, wide: number]

/** Legt weitere Querschnitte zwischen die Stufen einer Tabelle, weich verbunden. */
function refine(rows: readonly Row[], steps: number): Row[] {
  const out: Row[] = []
  const pick = (i: number) => rows[clamp(i, 0, rows.length - 1)]
  for (let i = 0; i < rows.length - 1; i += 1) {
    const [a, b, c, d] = [pick(i - 1), pick(i), pick(i + 1), pick(i + 2)]
    for (let k = 0; k < steps; k += 1) {
      const t = k / steps
      out.push(
        b.map((_, n) => {
          if (n === 0) return mix(b[0], c[0], t)
          const m1 = (c[n] - a[n]) / 2
          const m2 = (d[n] - b[n]) / 2
          const t2 = t * t
          const t3 = t2 * t
          return (
            b[n] * (2 * t3 - 3 * t2 + 1) + m1 * (t3 - 2 * t2 + t) + c[n] * (3 * t2 - 2 * t3) + m2 * (t3 - t2)
          )
        }) as unknown as Row,
      )
    }
  }
  out.push(rows[rows.length - 1])
  return out
}

// --- Tabellen: Stelle, Versatz nach vorn, halbe Tiefe, halbe Breite ---

/** Rumpf, die Stelle in cm über den Hüftgelenken */
const TRUNK = refine(
  [
    [-9, -1.2, 9.2, 13.4],
    [-4, -2, 11.4, 15.6],
    [2, -2, 11.8, 16.1],
    [8, -1.2, 11, 15.3],
    [15, -0.2, 9.8, 13.8],
    [22, 0.4, 9.9, 13.9],
    [30, 0.9, 11.3, 15.8],
    [38, 1.1, 12.4, 17.2],
    [44, 0.4, 11.8, 17.2],
    [48.5, -0.6, 9.4, 14.6],
    [51.5, -1.3, 7.5, 10.2],
    [54, -1.6, 6, 6.6],
  ],
  2,
)
/** Ab hier liegt das T-Shirt über der Hose, in cm über den Hüftgelenken */
const HEM = 5
const SHORTS_TOP = 9

/** Oberschenkel. Die Tiefe zeigt zum Knie hin. */
const THIGH_ROWS = refine(
  [
    [0, 0, 9, 8.6],
    [0.15, 0.5, 9.5, 8.9],
    [0.35, 0.9, 9, 8.4],
    [0.6, 0.7, 7.7, 7.3],
    [0.82, 0.3, 6.3, 6.1],
    [0.94, 0.5, 5.9, 5.7],
    [1, 0.7, 5.6, 5.5],
  ],
  2,
)
const SHIN_ROWS = refine(
  [
    [0, 0.6, 5.6, 5.4],
    [0.1, 0.1, 5.5, 5.2],
    [0.28, -1.5, 6.1, 5.7],
    [0.5, -1.2, 5.1, 4.8],
    [0.75, -0.4, 3.7, 3.7],
    [0.93, -0.1, 3.3, 3.3],
    [1, -0.1, 3.5, 3.4],
  ],
  2,
)
/** Hosenbein */
const SHORTS_ROWS = refine(
  [
    [0, 0, 9.4, 9],
    [0.15, 0.5, 10.4, 9.7],
    [0.35, 0.9, 10.2, 9.6],
    [0.58, 0.8, 9.7, 9.3],
  ],
  2,
)
/** Oberarm. Die Tiefe zeigt zur Beugeseite (Bizeps). */
const UPPER_ROWS = refine(
  [
    [0, 0, 6, 5.6],
    [0.18, 0.2, 6, 5.6],
    [0.38, 0.4, 5.2, 4.7],
    [0.58, 0.6, 5.1, 4.5],
    [0.82, 0.1, 4.2, 4],
    [1, -0.1, 3.9, 4.1],
  ],
  2,
)
/** Unterarm bis zum Handgelenk, gemessen am Weg bis zur Mitte der Faust */
const FORE_ROWS = refine(
  [
    [0, 0, 4, 4.1],
    [0.12, 0.3, 4.6, 4.5],
    [0.27, 0.4, 4.7, 4.3],
    [0.52, 0.1, 3.7, 3.4],
    [0.72, 0, 2.7, 3],
    [0.86, 0, 2.8, 3.1],
  ],
  2,
)
const SLEEVE_ROWS = refine(
  [
    [0, 0, 7, 6.6],
    [0.18, 0.2, 7.1, 6.6],
    [0.38, 0.4, 6.6, 6.2],
    [0.56, 0.5, 6.7, 6.3],
  ],
  2,
)
/** Schuh: Weg von der Ferse zur Spitze in cm, Höhe der Unterkante, halbe Höhe, halbe Breite */
const SHOE = refine(
  [
    [0, 0, 3, 2.8],
    [2.5, 0, 3.9, 3.5],
    [7, 0, 4.5, 3.7],
    [11, 0, 4.4, 3.9],
    [15, 0, 3.5, 4.4],
    [20, 0, 2.6, 4.7],
    [24, 0, 2, 4],
    [26.5, 0, 1.4, 2.6],
  ],
  2,
)

// --- Muskeln ---

/** Sitz eines Muskels: Stelle, Winkel um das Glied (0 = vorn, 90 = außen, 180 = hinten), halbe Länge, Breite, Dicke */
type Patch = readonly [s: number, angle: number, long: number, wide: number, thick: number, crosswise?: boolean]

const TRUNK_MUSCLES: Partial<Record<Muscle, readonly Patch[]>> = {
  chest: [[37.5, 36, 7.5, 10.5, 5, true]],
  abs: [[19, 0, 15, 8, 5]],
  obliques: [[17, 68, 12, 7, 5]],
  lats: [[29, 128, 14, 8.5, 6]],
  upperBack: [[42, 158, 9, 8, 5]],
  traps: [[50, 150, 7.5, 8.5, 5]],
  lowerBack: [[13, 166, 11, 7, 5]],
}
const HIP_MUSCLES: Partial<Record<Muscle, readonly Patch[]>> = {
  glutes: [[-2, 146, 10.5, 9.5, 8]],
  abductors: [[0, 84, 9, 8, 6]],
}
const THIGH_MUSCLES: Partial<Record<Muscle, readonly Patch[]>> = {
  quads: [[0.52, 20, 18, 7.5, 5]],
  hamstrings: [[0.54, 180, 17, 7, 5]],
  adductors: [[0.36, -85, 14, 7, 5]],
  abductors: [[0.2, 52, 13, 7.5, 5], [0.24, 8, 9, 6, 4]],
  glutes: [[0.02, 165, 10, 8, 7]],
}
/** Was davon bis unter das Hosenbein reicht */
const LOW_THIGH = Object.fromEntries(
  Object.entries(THIGH_MUSCLES).filter(([, patches]) => patches.some(([s]) => s > 0.3)),
) as Partial<Record<Muscle, readonly Patch[]>>
const SHIN_MUSCLES: Partial<Record<Muscle, readonly Patch[]>> = {
  calves: [[0.3, 180, 11.5, 5.5, 4]],
}
const UPPER_MUSCLES: Partial<Record<Muscle, readonly Patch[]>> = {
  biceps: [[0.58, 0, 9, 4.6, 3.4]],
  triceps: [[0.5, 180, 10.5, 4.6, 3.4]],
}
const FORE_MUSCLES: Partial<Record<Muscle, readonly Patch[]>> = {
  forearms: [[0.25, 90, 8, 4.4, 3.4]],
}

export interface Glow {
  muscles: readonly Muscle[]
  /** 0 = locker, 1 = ganz angespannt */
  effort: number
}

/** Alles, was sich beim Zeichnen eines Glieds nicht ändert */
interface Frame {
  a: V3
  /** Richtung entlang des Glieds und seine Länge */
  u: V3
  len: number
  front: V3
  outer: V3
}

function shine(
  pen: Pen,
  glow: Glow,
  inside: Path2D | null,
  table: Partial<Record<Muscle, readonly Patch[]>>,
  frame: (s: number) => Frame,
  rows: readonly Row[],
  measured: boolean,
) {
  for (const muscle of glow.muscles) {
    for (const [s, angle, long, wide, thick, crosswise] of table[muscle] ?? []) {
      const { a, u, len, front, outer } = frame(s)
      const normal = add(times(front, cos(angle)), times(outer, sin(angle)))
      const tangent = add(times(front, -sin(angle)), times(outer, cos(angle)))
      const seen = ease(-0.42, 0.3, pen.faces(normal))
      const row = rows.reduce((best, r) => (Math.abs(r[0] - s) < Math.abs(best[0] - s) ? r : best))
      const out = Math.hypot(row[2] * cos(angle), row[3] * sin(angle)) - thick * 0.72
      const center = from(a, [u, measured ? 0 : s * len], [front, row[1]], [normal, out])
      const alpha = seen * (0.5 + 0.5 * glow.effort)
      const [l, w] = [times(u, long), times(tangent, wide)]
      pen.glow(inside, center, [l, w, times(normal, thick)], alpha)
      pen.fibres(inside, center, crosswise ? w : l, crosswise ? l : w, alpha)
    }
  }
}

/** Sichtbarer Teil eines Rings um ein Glied: Saum, Kragen */
function rim(pen: Pen, c: V3, a: V3, b: V3, width: number, alpha = 0.9) {
  const points: V3[] = []
  const n = 20
  const seen = Array.from({ length: n }, (_, i) => {
    const angle = (i / n) * 360
    return pen.faces(add(times(unit(a), cos(angle)), times(unit(b), sin(angle)))) > -0.04
  })
  const first = seen.findIndex((s, i) => s && !seen[(i + n - 1) % n])
  if (first < 0) return
  for (let i = 0; i < n && seen[(first + i) % n]; i += 1) {
    const angle = ((first + i) / n) * 360
    points.push(add(c, add(times(a, cos(angle)), times(b, sin(angle)))))
  }
  pen.line(points, width, pen.tones.ink, alpha)
}

/** Stelle und Richtungen entlang der Wirbelsäule, y in cm über der Hüfte */
interface Spine {
  at: (y: number) => { p: V3; up: V3; front: V3; outer: V3 }
}

function spine(pose: Omit<Pose, 'arms' | 'legs'>): Spine {
  const forward = pose.axes?.forward ?? FORWARD
  const up = pose.axes?.up ?? UP
  const outer = cross(forward, up)
  const bend = pose.bend ?? 0
  const twist = pose.twist ?? 0
  const dir = (deg: number) => add(times(forward, cos(deg)), times(up, sin(deg)))
  // Der Bogen verteilt sich auf die Strecke von der Hüfte bis zu den Schultern.
  const low = pose.bendFrom ?? 0
  const angle = (y: number) => pose.lean + bend * (0.5 - clamp((y - low) / (TORSO - low), 0, 1.1))
  const step = 3
  const points: V3[] = [pose.hip]
  for (let y = 0; y < 60; y += step) points.push(from(points[points.length - 1], [dir(angle(y + step / 2)), step]))
  return {
    at: (y) => {
      const u = dir(angle(y))
      const f = dir(angle(y) - 90)
      const i = clamp(Math.floor(y / step), 0, points.length - 2)
      const p = y < 0 ? from(pose.hip, [u, y]) : mix3(points[i], points[i + 1], y / step - i)
      const turn = twist * ease(4, 40, y)
      if (turn === 0) return { p, up: u, front: f, outer }
      return {
        p,
        up: u,
        front: add(times(f, cos(turn)), times(outer, sin(turn))),
        outer: add(times(outer, cos(turn)), times(f, -sin(turn))),
      }
    },
  }
}

/** Eine Stelle am Rumpf: Höhe über der Hüfte, Abstand nach vorn und nach rechts */
export function onTrunk(pose: Omit<Pose, 'arms' | 'legs'>, y: number, front: number, side = 0): V3 {
  const s = spine(pose).at(Math.min(y, 58))
  return from(s.p, [s.up, y - Math.min(y, 58)], [s.front, front], [s.outer, side])
}

/** Wo eine Haltung ihre Gelenke hat. Übungen nutzen das, um Geräte daran auszurichten. */
function jointsOf(pose: Pose) {
  const back = spine(pose)
  const chest = back.at(TORSO)
  const arms = Array.isArray(pose.arms) ? pose.arms : [pose.arms, flip(pose.arms, pose)]
  const legs = Array.isArray(pose.legs) ? pose.legs : [pose.legs, flipLeg(pose.legs, pose)]
  const hipOuter = back.at(0).outer
  return {
    back,
    chest,
    arms: arms.map((arm, i) => {
      const side = i === 0 ? 1 : -1
      const rest = from(chest.p, [chest.outer, side * SHOULDER_SIDE])
      const way = unit(sub(arm.hand, rest))
      // Beim Heben und Vorstrecken wandert die Schulter mit.
      const lift = ease(-0.1, 1.05, dot(way, chest.up))
      const reach = dot(way, chest.front)
      const shoulder = from(
        rest,
        [chest.up, 4.5 * lift],
        [chest.outer, -side * 2.6 * lift],
        [chest.front, 2.6 * reach],
      )
      return { ...arm, side, shoulder, ...named(bendTo(shoulder, arm.hand, UPPER, arm.palm ? WRIST : FORE, arm.elbow)) }
    }),
    legs: legs.map((leg, i) => {
      const side = i === 0 ? 1 : -1
      const hip = from(pose.hip, [hipOuter, side * HIP_SIDE])
      const bent = bendTo(hip, leg.ankle, THIGH, SHIN, leg.knee ?? pose.axes?.forward ?? FORWARD)
      return { ...leg, side, hip, knee: bent.joint, ankle: bent.end, axis: bent.axis }
    }),
  }
}

const named = (b: { joint: V3; end: V3; axis: V3 }) => ({ elbow: b.joint, hand: b.end, axis: b.axis })

/** Dieselbe Richtung oder Stelle auf der anderen Körperseite */
function other(v: V3, pose: Pose, isPoint: boolean): V3 {
  const forward = pose.axes?.forward ?? FORWARD
  const up = pose.axes?.up ?? UP
  const outer = cross(forward, up)
  const base = isPoint ? sub(v, pose.hip) : v
  const flipped = from(base, [outer, -2 * dot(base, outer)])
  return isPoint ? add(pose.hip, flipped) : flipped
}
const flip = (arm: Arm, pose: Pose): Arm => ({
  ...arm,
  hand: other(arm.hand, pose, true),
  elbow: other(arm.elbow, pose, false),
  grip: arm.grip && other(arm.grip, pose, false),
  palm: arm.palm && other(arm.palm, pose, false),
})
const flipLeg = (leg: Leg, pose: Pose): Leg => ({
  ...leg,
  ankle: other(leg.ankle, pose, true),
  knee: leg.knee && other(leg.knee, pose, false),
  toe: leg.toe && other(leg.toe, pose, false),
})

/** Kleine Figuren bekommen etwas kräftigere Glieder und einen größeren Kopf, sonst zerfallen sie. */
const BOLD = 1.16

const thicker = (rows: readonly Row[], by: number): Row[] =>
  rows.map(([s, off, deep, wide]) => [s, off, deep * by, wide * by])

const BOLD_ROWS = new Map<readonly Row[], Row[]>()
const rowsFor = (pen: Pen, rows: readonly Row[]): readonly Row[] => {
  if (!pen.small) return rows
  let bold = BOLD_ROWS.get(rows)
  if (!bold) BOLD_ROWS.set(rows, (bold = thicker(rows.filter((_, i) => i % 2 === 0 || i === rows.length - 1), BOLD)))
  return bold
}

/** Der Teil eines Glieds ab der Stelle s, also das, was unter Ärmel oder Hosenbein hervorschaut */
function restOf(rows: readonly Row[], s: number): Row[] {
  const next = rows.findIndex((row) => row[0] > s)
  const [a, b] = [rows[next - 1], rows[next]]
  const cut = a.map((n, i) => mix(n, b[i], (s - a[0]) / (b[0] - a[0]))) as unknown as Row
  return [cut, ...rows.slice(next)]
}
/** Zeigt das Glied zum Betrachter, beginnt die Haut am Saum, sonst verdeckt der Stoff ihren Anfang. */
const LEG_OUT = [restOf(THIGH_ROWS, 0.5), restOf(THIGH_ROWS, 0.575)]
const ARM_OUT = [restOf(UPPER_ROWS, 0.48), restOf(UPPER_ROWS, 0.555)]

/** Dunkler Stoff: Striche über die ganze Breite, im Schatten kräftiger */
const CLOTH = { reach: 1.4, gap: 2.2, width: 1.2, full: 0.7, slant: 0.3, alpha: 0.6 }

/** Haut auf der abgewandten Seite: gleichmäßige Striche über die ganze Breite */
const BEHIND = { reach: 0, gap: 2.4, full: 0.55, alpha: 0.5 }

/** Setzt den Menschen in die Zeichnung. */
export function person(scene: Scene, pose: Pose) {
  const { pen, glow, breath } = scene
  const joints = jointsOf(pose)
  const { back } = joints
  const across0 = pen.faces(back.at(0).outer)
  // Von vorn oder hinten gesehen sind beide Seiten gleich nah.
  const level = Math.abs(across0) < 0.5
  const isFar = (side: number) => !level && side * across0 < 0

  // --- Beine ---
  const legs = joints.legs.map((leg) => shapeLeg(pen, leg, isFar(leg.side), back.at(0).up))
  for (const leg of legs) {
    const far = leg.far
    scene.on(leg.layer ?? (far ? LAYER.farLeg : LAYER.nearLeg), () => drawLeg(pen, glow, leg))
  }

  // --- Rumpf ---
  const trunk = (low: number, high: number, extra: number): Chain =>
    rowsFor(pen, TRUNK)
      .filter(([y]) => y >= low - 0.01 && y <= high + 0.01)
      .map(([y, off, deep, wide]) => {
        const s = back.at(y)
        const swell = 1 + 0.035 * breath * ease(20, 36, y)
        const thin = pen.small ? 1 / BOLD : 1
        return pen.disc(
          from(s.p, [s.front, off + (swell - 1) * 6]),
          times(s.front, (deep * thin + extra) * swell),
          times(s.outer, wide * thin + extra),
        )
      })

  // Zeigt ein liegender oder vorgebeugter Rumpf vom Betrachter weg, sähe man sonst von unten in das T-Shirt.
  const below = pose.lap && pen.faces(back.at(0).up) < 0
  scene.on(below ? LAYER.torso + 0.25 : LAYER.hips, () => {
    // Hüfte und Hosenbeine sind ein Stück Stoff, deshalb eine gemeinsame Kontur.
    const hips = trunk(-9, below ? HEM : SHORTS_TOP, 0)
    const inside = pen.form([hips, ...legs.filter((leg) => !leg.far).map((leg) => leg.shorts)], { tone: 'shorts' })
    pen.hatch(inside, hips, 16, pen.tones.shorts.line, CLOTH)
    shine(pen, glow, inside, bothSides(HIP_MUSCLES), frameOn(back), TRUNK, true)
  })

  scene.on(pose.lap ? LAYER.torso : LAYER.shirt, () => {
    const shirt = trunk(HEM, 54, 0.8)
    // Vom Hals zu den Schultern: Der Stoff folgt den Armen, wenn sie sich heben.
    const nape = back.at(49)
    const yokes = joints.arms.map((arm) => {
      const { center, r } = shoulderCap(arm)
      return [
        pen.ball(from(nape.p, [nape.front, -0.8], [nape.outer, arm.side * 5]), 5.8),
        pen.ball(mix3(from(nape.p, [nape.outer, arm.side * 5]), center, 0.55), 5.9),
        pen.ball(center, r),
      ]
    })
    const inside = pen.form([shirt, ...yokes], { tone: 'shirt' })
    shine(pen, glow, inside, bothSides(TRUNK_MUSCLES), frameOn(back), TRUNK, true)
    pen.hatch(inside, shirt, 49, pen.tones.shirt.line, { reach: 1.25, gap: 2.4, width: 1, alpha: 0.6 })
    if (!pen.small) drawFolds(pen, back)
    if (!pen.small) {
      const low = back.at(HEM)
      rim(pen, from(low.p, [low.front, -1.7]), times(low.front, 12.3), times(low.outer, 17), 0.6, 0.75)
    }
  })

  // --- Hals und Kopf ---
  const chestUp = back.at(TORSO)
  const nod = pose.nod ?? 0
  const tip = (deg: number, v: 'up' | 'front') =>
    v === 'up'
      ? add(times(chestUp.up, cos(deg)), times(chestUp.front, sin(deg)))
      : add(times(chestUp.front, cos(deg)), times(chestUp.up, -sin(deg)))
  const headUp = tip(nod, 'up')
  const headFront = tip(nod, 'front')
  const neckUp = tip(nod * 0.55 + 8, 'up')
  // Zeigt der Hals vom Betrachter weg, verdeckt das T-Shirt seinen Ansatz, sonst sitzt der Kragen
  // davor etwas tiefer. Dazwischen gleitet er, damit beim Vorbeugen nichts springt.
  const away = pen.faces(chestUp.up)
  const base = back.at(mix(54.5, 51.5, ease(0, 0.14, away)))
  const neckLow = from(base.p, [base.front, -1.2])
  const neckTop = from(back.at(51.5).p, [base.front, -1.2], [neckUp, 10])
  const head = from(neckTop, [headUp, 7], [headFront, 2.2])
  const shirtLayer = pose.lap ? LAYER.torso : LAYER.shirt
  scene.on(away < 0 ? shirtLayer - 0.5 : pose.lap ? LAYER.head : LAYER.shirt + 1, () => {
    const neck = tube(
      pen,
      neckLow,
      neckTop,
      tip(nod * 0.55, 'front'),
      [
        [0, 0, 6.2, 6.8],
        [0.3, 0, 5.5, 5.7],
        [0.7, 0, 5.3, 5.3],
        [1.1, 0, 5.3, 5.3],
      ],
      chestUp.outer,
    )
    const inside = pen.form([neck], { tone: 'skin', shade: 1.3 })
    pen.hatch(inside, neck, 11, pen.tones.skin.line, { reach: 1.1, gap: 2, alpha: 0.6 })
    if (!pen.small && away >= 0) rim(pen, from(neckLow, [base.up, 0.2]), times(base.front, 6.5), times(base.outer, 7), 0.6, 0.8)
    drawHead(pen, head, headFront, headUp, chestUp.outer)
  })

  // --- Arme ---
  for (const arm of joints.arms) {
    const layer = arm.layer ?? (isFar(arm.side) ? LAYER.farArm : LAYER.nearArm)
    const far = isFar(arm.side) && !arm.bright
    const { bare, sleeve, towardEye } = shapeArm(pen, glow, arm, far, chestUp)
    // Kommt der Arm auf den Betrachter zu, liegt er vor seinem Ärmel, sonst dahinter.
    if (towardEye) scene.on(arm.sleeve ?? layer, sleeve)
    scene.on(layer, bare)
    if (!towardEye) scene.on(arm.sleeve ?? layer, sleeve)
    scene.on(layer + LAYER.hand, () => drawHand(pen, arm, far))
  }
  return joints
}

/** Falten im T-Shirt: Punkte als [cm über der Hüfte, Winkel um den Rumpf] */
const FOLDS: readonly (readonly (readonly [number, number])[])[] = [
  [[6, 62], [11, 56], [16, 44]],
  [[6, -48], [12, -46], [18, -38]],
  [[41, 74], [35, 66], [31, 52]],
  [[41, -74], [34, -64], [30, -52]],
  [[37, 86], [30, 82], [25, 72]],
  [[6, 118], [12, 124], [17, 136]],
  [[6, -128], [13, -132], [19, -142]],
  [[40, 108], [34, 116], [30, 128]],
  [[40, -108], [33, -118], [29, -130]],
  [[7, 88], [13, 84], [21, 86]],
]
function drawFolds(pen: Pen, back: Spine) {
  for (const fold of FOLDS) {
    const middle = fold[1]
    const m = back.at(middle[0])
    if (pen.faces(add(times(m.front, cos(middle[1])), times(m.outer, sin(middle[1])))) < 0.25) continue
    pen.line(
      fold.map(([y, angle]) => {
        const s = back.at(y)
        const row = TRUNK.reduce((best, r) => (Math.abs(r[0] - y) < Math.abs(best[0] - y) ? r : best))
        return from(s.p, [s.front, row[1] + cos(angle) * (row[2] + 0.7)], [s.outer, sin(angle) * (row[3] + 0.7)])
      }),
      0.5,
      pen.tones.ink,
      0.42,
    )
  }
}

/** Tabelle für den Rumpf: Was nicht genau vorn oder hinten sitzt, gibt es rechts und links. */
function bothSides(table: Partial<Record<Muscle, readonly Patch[]>>) {
  return Object.fromEntries(
    Object.entries(table).map(([muscle, patches]) => [
      muscle,
      patches.flatMap((p): Patch[] => (p[1] === 0 ? [p] : [p, [p[0], -p[1], p[2], p[3], p[4], p[5]]])),
    ]),
  ) as Partial<Record<Muscle, readonly Patch[]>>
}

const frameOn =
  (back: Spine) =>
  (y: number): Frame => {
    const s = back.at(y)
    return { a: s.p, u: s.up, len: 1, front: s.front, outer: s.outer }
  }

type LegJoints = ReturnType<typeof jointsOf>['legs'][number]
type ArmJoints = ReturnType<typeof jointsOf>['arms'][number]

/** Querschnitte eines Glieds von a nach b. front: wohin die Tiefe der Tabelle zeigt */
const limb = (pen: Pen, a: V3, b: V3, front: V3, outer: V3, rows: readonly Row[]) =>
  tube(pen, a, b, front, rowsFor(pen, rows), outer)

/** Rechnet die Formen eines Beins aus: Haut, Hosenbein und wohin seine Seiten zeigen */
function shapeLeg(pen: Pen, leg: LegJoints, far: boolean, spineUp: V3) {
  const { hip, knee, ankle, axis, side } = leg
  const u = unit(sub(knee, hip))
  const v = unit(sub(ankle, knee))
  const outer = times(axis, dot(axis, RIGHT) * side >= 0 ? 1 : -1)
  // Die Drehachse des Gelenks zeigt, wo vorn ist: auf der Seite, zu der das Knie ausweicht.
  const front1 = cross(axis, u)
  const front2 = cross(axis, v)
  // Im Stand beginnt das Hosenbein unter dem Saum des T-Shirts, gebeugt schon am Hüftgelenk.
  const start = from(hip, [u, 5.5 * ease(0.35, 0.95, -dot(u, spineUp))])
  const shorts = [pen.ball(start, 8.8), ...limb(pen, hip, knee, front1, outer, SHORTS_ROWS).slice(2)]
  return {
    ...leg,
    far,
    u,
    v,
    outer,
    front1,
    front2,
    shin: limb(pen, knee, ankle, front2, outer, SHIN_ROWS),
    thigh: limb(pen, hip, knee, front1, outer, LEG_OUT[pen.faces(u) > 0 ? 1 : 0]),
    shorts,
    // Für die Schraffur: Sie beginnt schon auf der Rundung über dem Hüftgelenk.
    crown: [
      pen.disc(from(start, [u, -9]), times(front1, 5.5), times(outer, 5.5)),
      pen.disc(from(start, [u, -4.5]), times(front1, 9), times(outer, 9)),
      ...shorts.slice(1),
    ],
  }
}

function drawLeg(pen: Pen, glow: Glow, leg: ReturnType<typeof shapeLeg>) {
  const { hip, knee, ankle, far, u, v, outer, front1, front2, shin, thigh, shorts, crown } = leg
  const skin: ToneName = far ? 'skinFar' : 'skin'
  const place = (a: V3, dir: V3, len: number, front: V3) => () => ({ a, u: dir, len, front, outer })
  const onThigh = place(hip, u, length(sub(knee, hip)), front1)
  drawShoe(pen, leg, front2, outer, far)
  const bare = () => {
    const cap = [pen.ball(from(knee, [front1, 0.7]), pen.small ? 6.2 : 5.4)]
    const inside = pen.form([thigh, shin, cap], { tone: skin })
    shine(pen, glow, inside, LOW_THIGH, onThigh, THIGH_ROWS, false)
    shine(pen, glow, inside, SHIN_MUSCLES, place(knee, v, length(sub(ankle, knee)), front2), SHIN_ROWS, false)
    if (far) for (const [chain, long] of [[thigh, THIGH * 0.45], [shin, SHIN]] as const) pen.hatch(inside, chain, long, pen.tones[skin].line, BEHIND)
    else pen.hatch(inside, shin, SHIN, pen.tones[skin].line, { reach: 0.8, gap: 2.4, width: 0.7, end: 0.94, alpha: 0.5 })
  }
  const cloth = () => {
    const inside = pen.form([shorts], { tone: far ? 'shortsFar' : 'shorts', fade: 0.45 })
    shine(pen, glow, inside, THIGH_MUSCLES, onThigh, THIGH_ROWS, false)
    pen.hatch(inside, crown, THIGH * 0.58 + 9, pen.tones.shorts.line, CLOTH)
  }
  // Zeigt der Oberschenkel zum Betrachter, liegt das Knie vor dem Hosenbein.
  if (pen.faces(u) > 0) {
    cloth()
    bare()
  } else {
    bare()
    cloth()
  }
}

function drawShoe(pen: Pen, leg: LegJoints, shinFront: V3, outer: V3, far: boolean) {
  const toe = unit(leg.toe ?? shinFront)
  const up = across(unit(sub(leg.knee, leg.ankle)), toe)
  const wide = across(outer, toe)
  const heel = from(leg.ankle, [up, -ANKLE], [toe, -6.5])
  const by = pen.small ? 1.15 : 1
  const chain: Chain = SHOE.filter((_, i) => !pen.small || i % 2 === 0).map(([x, low, h, w]) =>
    pen.disc(from(heel, [toe, x], [up, low + h]), times(up, h * by), times(wide, w * by)),
  )
  const inside = pen.form([chain], { tone: far ? 'shoeFar' : 'shoe' })
  if (pen.small) return
  // Sohle
  const near = pen.faces(wide) >= 0 ? wide : times(wide, -1)
  pen.line(
    [
      from(heel, [toe, -0.6], [up, 1.9], [near, 2.6]),
      from(heel, [toe, 8], [up, 1.7], [near, 3.6]),
      from(heel, [toe, 17], [up, 1.6], [near, 4.4]),
      from(heel, [toe, 25.8], [up, 1.7], [near, 2.4]),
    ],
    0.55,
    pen.tones.ink,
    0.8,
    inside,
  )
}

/** Rundung der Schulter. Hängt der Arm, sitzt sie etwas tiefer, so fallen die Schultern vom Hals her ab. */
const shoulderCap = ({ shoulder, elbow }: ArmJoints) => ({
  center: from(shoulder, [unit(sub(elbow, shoulder)), 1.7]),
  r: 6.1,
})

/** Ein Arm in zwei Teilen, damit Ärmel und Unterarm auf verschiedenen Ebenen liegen können */
function shapeArm(pen: Pen, glow: Glow, arm: ArmJoints, far: boolean, chest: { front: V3; outer: V3; up: V3 }) {
  const { shoulder, elbow, hand, axis, side } = arm
  const skin: ToneName = far ? 'skinFar' : 'skin'
  const u = unit(sub(elbow, shoulder))
  const v = unit(sub(hand, elbow))
  // Die Beugeseite liegt dem Ellenbogen gegenüber.
  const front1 = times(cross(axis, u), -1)
  const front2 = times(cross(axis, v), -1)
  const outer = times(axis, dot(axis, times(chest.outer, side)) >= 0 ? 1 : -1)
  const towardEye = pen.faces(u) > 0
  const place = (a: V3, dir: V3, len: number, front: V3) => () => ({ a, u: dir, len, front, outer })
  const len = length(sub(elbow, shoulder))
  const onUpper = place(shoulder, u, len, front1)
  const bare = () => {
    const upper = limb(pen, shoulder, elbow, front1, outer, ARM_OUT[towardEye ? 1 : 0])
    const fore = limb(pen, elbow, arm.palm ? from(hand, [v, FORE - WRIST]) : hand, front2, outer, FORE_ROWS)
    const tip = [pen.ball(elbow, pen.small ? 4.7 : 4.1)]
    const inside = pen.form([upper, fore, tip], { tone: skin })
    shine(pen, glow, inside, UPPER_MUSCLES, onUpper, UPPER_ROWS, false)
    shine(pen, glow, inside, FORE_MUSCLES, place(elbow, v, FORE, front2), FORE_ROWS, false)
    if (far) pen.hatch(inside, fore, WRIST, pen.tones[skin].line, BEHIND)
    else pen.hatch(inside, fore, WRIST, pen.tones[skin].line, { reach: 0.8, gap: 2.3, width: 0.7, alpha: 0.5 })
  }
  const sleeve = () => {
    const cuff = limb(pen, shoulder, elbow, front1, outer, SLEEVE_ROWS)
    const cap = shoulderCap(arm)
    const cloth = pen.form([[pen.ball(cap.center, cap.r), ...cuff.slice(1)]], { tone: far ? 'shirtFar' : 'shirt', fade: 0.45 })
    shine(pen, glow, cloth, UPPER_MUSCLES, onUpper, UPPER_ROWS, false)
    // Die drei Teile der Schulter sitzen am Rumpf fest und drehen sich nicht mit dem Arm.
    for (const [muscle, dir] of [
      ['frontDelt', add(times(chest.front, 0.8), times(chest.outer, 0.45 * side))],
      ['sideDelt', times(chest.outer, side)],
      ['rearDelt', add(times(chest.front, -0.85), times(chest.outer, 0.4 * side))],
    ] as [Muscle, V3][]) {
      if (!glow.muscles.includes(muscle)) continue
      const n = across(dir, u)
      pen.glow(
        cloth,
        from(shoulder, [u, 4.5], [n, 3.4]),
        [times(u, 9.5), times(cross(u, n), 6), times(n, 4.6)],
        ease(-0.42, 0.3, pen.faces(n)) * (0.5 + 0.5 * glow.effort),
      )
    }
    pen.hatch(cloth, cuff, UPPER * 0.56, pen.tones.shirt.line, { reach: 1.25, gap: 2.3, width: 1, full: far ? 0.5 : 0, alpha: 0.6, start: 0.2 })
    if (!pen.small) {
      const c = from(shoulder, [u, len * 0.56], [front1, 0.5])
      rim(pen, c, times(front1, 6.7), times(outer, 6.3), 0.6, 0.8)
    }
  }
  return { bare, sleeve, towardEye }
}

function drawHand(pen: Pen, arm: ArmJoints, far: boolean) {
  const v = unit(sub(arm.hand, arm.elbow))
  const tone: ToneName = far ? 'skinFar' : 'skin'
  const by = pen.small ? BOLD : 1
  if (arm.palm) {
    const dir = unit(arm.palm)
    const flat = across(v, dir)
    const wide = cross(dir, flat)
    const chain = [
      pen.disc(from(arm.hand, [dir, -1]), times(flat, 2.4 * by), times(wide, 3 * by), times(dir, 2)),
      pen.disc(from(arm.hand, [dir, 5], [flat, 0.6]), times(flat, 1.8 * by), times(wide, 4.2 * by)),
      pen.disc(from(arm.hand, [dir, 11], [flat, 1.2]), times(flat, 1.2 * by), times(wide, 3.8 * by)),
      pen.disc(from(arm.hand, [dir, 16.5], [flat, 1.6]), times(flat, 0.8 * by), times(wide, 2.6 * by)),
    ]
    const inside = pen.form([chain], { tone })
    if (pen.small) return
    const top = pen.faces(flat) >= 0 ? 1 : -1
    for (const k of [-1.7, 0.1, 1.9]) {
      pen.line(
        [
          from(arm.hand, [dir, 8.5], [wide, k * 1.15], [flat, 1 + top * 1.3]),
          from(arm.hand, [dir, 18], [wide, k * 0.8], [flat, 1.6 + top * 0.6]),
        ],
        0.5,
        pen.tones.ink,
        0.6,
        inside,
      )
    }
    return
  }
  const grip = across(arm.grip ?? [0, 0, 1], v)
  const deep = cross(v, grip)
  const fist: Disc[] = [
    pen.disc(from(arm.hand, [v, -3.4]), times(v, 2.6 * by), times(grip, 3.2 * by), times(deep, 2.8 * by)),
    pen.disc(from(arm.hand, [v, 0.6]), times(v, 3.6 * by), times(grip, 4.4 * by), times(deep, 3.6 * by)),
  ]
  pen.form([fist], { tone })
  if (pen.small) return
  // Finger: kurze Striche über die Seite, die zu sehen ist
  const near = pen.faces(deep) >= 0 ? deep : times(deep, -1)
  if (pen.faces(near) < 0.35) return
  for (const k of [-1.7, 0.3, 2.2]) {
    pen.line(
      [
        from(arm.hand, [grip, k], [v, 0.2], [near, 3.4]),
        from(arm.hand, [grip, k + 0.2], [v, 3.4], [near, 2.4]),
      ],
      0.45,
      pen.tones.ink,
      0.65,
    )
  }
}

// --- Kopf ---

/** Haaransatz: Höhe über der Schädelmitte in Grad, von vorn (0) über das Ohr (90) bis in den Nacken (180) */
const HAIRLINE: readonly (readonly [number, number])[] = [
  [0, 31],
  [30, 34],
  [52, 31],
  [63, 20],
  [71, 0],
  [78, -20],
  [86, -20],
  [94, -4],
  [104, -2],
  [114, -18],
  [135, -36],
  [160, -46],
  [180, -48],
]
const hairAt = (angle: number) => {
  const a = Math.abs(angle)
  const i = Math.max(1, HAIRLINE.findIndex(([x]) => x >= a))
  const [x0, y0] = HAIRLINE[i - 1]
  const [x1, y1] = HAIRLINE[i]
  return mix(y0, y1, (a - x0) / (x1 - x0))
}

function drawHead(pen: Pen, center: V3, front: V3, up: V3, outer: V3) {
  const by = pen.small ? 1.12 : 1
  const p = (f: number, u: number, l = 0): V3 => from(center, [front, f * by], [up, u * by], [outer, l * by])
  const axes = (f: number, u: number, l: number): [V3, V3, V3] => [
    times(front, f * by),
    times(up, u * by),
    times(outer, l * by),
  ]
  const skull = p(-0.4, 2.6)
  const SKULL = [9.9, 9.6, 7.9] as const
  const shapes: Chain[] = [
    [pen.disc(skull, ...axes(...SKULL))],
    // Vom Wangenknochen zum Kinn
    [
      pen.disc(p(2.6, 0), ...axes(6.6, 7, 6.6)),
      pen.disc(p(4, -4.6), ...axes(4.9, 4.6, 5.4)),
      pen.disc(p(4.9, -7.9), ...axes(3.8, 3.2, 4.1)),
    ],
    // Hinterkopf in den Nacken
    [pen.disc(p(-2.5, 0), ...axes(6.6, 6.4, 6.2)), pen.disc(p(-1, -6), ...axes(5, 4, 4.8))],
  ]
  // Die Nase ist nur angedeutet.
  if (!pen.small) shapes.push([pen.disc(p(8.3, 0.6), ...axes(1.1, 1.4, 1)), pen.disc(p(10, -2.6), ...axes(1.2, 1.1, 1.3)), pen.disc(p(8.4, -3.6), ...axes(1, 0.9, 1.2))])
  const face = pen.form(shapes, { tone: 'skin' })
  pen.hatch(face, shapes[1], 9, pen.tones.skin.line, { reach: 0.6, gap: 2, start: 0.2, alpha: 0.6 })

  // Haare: das Stück der Schädeloberfläche über dem Haaransatz
  const surface = (angle: number, height: number, more = 1): V3 => {
    const flat = cos(height)
    return from(
      skull,
      [front, cos(angle) * flat * SKULL[0] * by * more],
      [outer, sin(angle) * flat * SKULL[2] * by * more],
      [up, sin(height) * SKULL[1] * by * more],
    )
  }
  const steps = pen.small ? 16 : 36
  const rings = pen.small ? 3 : 7
  pen.patches(
    (add2) => {
      for (let i = 0; i < steps; i += 1) {
        const a0 = -180 + (i / steps) * 360
        const a1 = -180 + ((i + 1) / steps) * 360
        for (let k = 0; k < rings; k += 1) {
          const f0 = k / rings
          const f1 = (k + 1) / rings
          const q = [
            surface(a0, mix(hairAt(a0), 90, f0), 1.05),
            surface(a1, mix(hairAt(a1), 90, f0), 1.05),
            surface(a1, mix(hairAt(a1), 90, f1), 1.05),
            surface(a0, mix(hairAt(a0), 90, f1), 1.05),
          ]
          const mid = times(add(add(q[0], q[1]), add(q[2], q[3])), 0.25)
          if (pen.faces(unit(sub(mid, skull))) > -0.3) add2(q)
        }
      }
    },
    'hair',
  )
  if (pen.small) return
  // Das Gesicht bleibt frei. Nur Schatten unter dem Haaransatz und ein Strich an der Nase,
  // damit es wie eine Skizze wirkt und nicht wie eine Maske.
  const shaded = pen.dark(outer) > 0 ? 1 : -1
  const fringe: Arc[] = []
  for (let i = 0; i <= 14; i += 1) {
    const angle = -63 + i * 9 + 3 * wobble(i)
    if (pen.faces(unit(sub(surface(angle, 10), skull))) < 0.25) continue
    const low = hairAt(angle)
    const long = (angle * shaded > 0 ? 17 : 11) + 6 * wobble(i * 7)
    fringe.push(pen.arc(surface(angle, low + 1), surface(angle + 2, low - long * 0.5), surface(angle + 5, low - long)))
  }
  pen.strokes(fringe, 0.45, pen.tones.skin.line, 0.8)
  const seen = ease(0.2, 0.5, pen.faces(front))
  if (seen > 0) {
    pen.line([p(9.3, 1.6, 0.9 * shaded), p(10.6, -1.7, 1.5 * shaded), p(10.6, -3.1, 0.4 * shaded)], 0.55, pen.tones.ink, 0.5 * seen)
  }
  // Strähnen vom Wirbel nach vorn und zur Seite
  for (let i = 0; i < 26; i += 1) {
    const angle = -180 + (i / 26) * 360 + 6 * wobble(i)
    const low = hairAt(clamp(angle, -180, 180))
    const mid = surface(angle, mix(low, 90, 0.35))
    if (pen.faces(unit(sub(mid, skull))) < 0.12) continue
    pen.line(
      [
        surface(angle, mix(low, 90, 0.08 + 0.05 * wobble(i * 3)), 1.05),
        surface(angle - 5, mix(low, 90, 0.35), 1.06),
        surface(angle - 12, mix(low, 90, 0.68 + 0.1 * wobble(i * 5)), 1.05),
      ],
      0.4,
      pen.tones.paper,
      0.3,
    )
  }
  // Ohr
  for (const side of [1, -1]) {
    if (pen.faces(times(outer, side)) < 0.2) continue
    pen.form([[pen.disc(p(-1.2, -0.2, 7.5 * side), ...axes(1.5, 2.5, 0.8))]], { tone: 'skin', ink: 0.7 })
  }
}
