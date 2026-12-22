// Das Skelett des 3D-Körpers. Maße in Metern, der Körper ist 1,76 m groß.
//
// Achsen: y nach oben, z nach vorn (dorthin schaut er), +x ist SEINE linke Seite.
// In der Grundstellung steht er aufrecht, die Arme hängen, alle Knochen sind ungedreht.

import { add, chain, cross, dot, len, mul, qAxes, qInv, qMul, sub, turn, unit, type Frame, type Quat, type Vec } from './math.ts'

export const BONES = [
  'pelvis', 'spine', 'chest', 'neck', 'head',
  'clavL', 'clavR', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR',
  'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR',
  'knuckleL', 'knuckleR', 'fingerL', 'fingerR',
  'hem',
] as const
export type Bone = (typeof BONES)[number]
export const boneIndex = Object.fromEntries(BONES.map((b, i) => [b, i])) as Record<Bone, number>

const PARENT: Record<Bone, Bone | null> = {
  pelvis: null, spine: 'pelvis', chest: 'spine', neck: 'chest', head: 'neck',
  clavL: 'chest', clavR: 'chest', armL: 'clavL', armR: 'clavR',
  foreL: 'armL', foreR: 'armR', handL: 'foreL', handR: 'foreR',
  thighL: 'pelvis', thighR: 'pelvis', shinL: 'thighL', shinR: 'thighR', footL: 'shinL', footR: 'shinR',
  knuckleL: 'handL', knuckleR: 'handR', fingerL: 'knuckleL', fingerR: 'knuckleR',
  hem: 'pelvis',
}

export const THIGH = 0.43
export const SHIN = 0.405
export const UPPER_ARM = 0.285
export const FOREARM = 0.25

const left: Partial<Record<Bone, Vec>> = {
  clavL: [0.03, 1.43, 0.0],
  armL: [0.182, 1.418, -0.018],
  foreL: [0.182, 1.418 - UPPER_ARM, -0.018],
  handL: [0.182, 1.418 - UPPER_ARM - FOREARM, -0.018],
  thighL: [0.09, 0.92, 0],
  shinL: [0.09, 0.92 - THIGH, 0],
  footL: [0.09, 0.92 - THIGH - SHIN, 0],
  // Die vier Finger beugen sich gemeinsam: am Grundgelenk und in der Mitte. Der Daumen gehört zur Hand.
  knuckleL: [0.18, 0.804, -0.018],
  fingerL: [0.178, 0.768, -0.018],
}
/** Wo jedes Gelenk in der Grundstellung liegt */
export const JOINT = {
  pelvis: [0, 0.95, 0],
  spine: [0, 1.045, -0.012],
  chest: [0, 1.2, -0.02],
  neck: [0, 1.462, -0.028],
  head: [0, 1.56, -0.01],
  // Der untere Saum des Hemds. Er sitzt hinten am Becken fest und rutscht vorn hoch, wenn sich die Hüfte beugt.
  hem: [0, 0.893, -0.1],
  ...left,
  ...Object.fromEntries(
    Object.entries(left).map(([b, p]) => [b.replace(/L$/, 'R'), [-p[0], p[1], p[2]]]),
  ),
} as Record<Bone, Vec>

const OFFSET = Object.fromEntries(
  BONES.map((b) => {
    const parent = PARENT[b]
    return [b, parent ? sub(JOINT[b], JOINT[parent]) : JOINT[b]]
  }),
) as Record<Bone, Vec>

const STILL: Quat = [0, 0, 0, 1]

/** Eine Haltung: wo das Becken ist, dazu Drehungen gegenüber dem jeweils übergeordneten Knochen. */
export interface Pose {
  root: Vec
  turn: Partial<Record<Bone, Quat>>
  /** Wo Hand- und Fußgelenke sind. Arme und Beine richten sich danach. `curl` = so weit sind die Finger gebeugt, in Grad */
  legs: Record<'L' | 'R', { ankle: Vec; pole: Vec; foot: Quat }>
  arms: Record<'L' | 'R', { wrist: Vec; pole: Vec; hand: Quat; curl?: [number, number] }>
}

export type Body = Record<Bone, Frame>

/**
 * Zwei Knochen, die von `from` nach `to` reichen: wo das Gelenk dazwischen sitzt.
 * `pole` ist die Richtung, in die Knie oder Ellenbogen zeigen.
 */
function reach(from: Vec, to: Vec, a: number, b: number, pole: Vec): { mid: Vec; end: Vec } {
  const d = sub(to, from)
  const dist = Math.min(len(d), (a + b) * 0.9995)
  const dir = unit(d)
  const side = unit(sub(pole, mul(dir, dot(pole, dir))))
  const along = (a * a - b * b + dist * dist) / (2 * dist)
  const out = Math.sqrt(Math.max(0, a * a - along * along))
  return { mid: add(from, add(mul(dir, along), mul(side, out))), end: add(from, mul(dir, dist)) }
}

/** Lage eines Knochens, der in der Grundstellung nach unten zeigt. `axis` ist die Achse des Gelenks. */
const aim = (p: Vec, to: Vec, axis: Vec): Frame => {
  const y = unit(sub(p, to))
  const x = unit(sub(axis, mul(y, dot(axis, y))))
  return { p, q: qAxes(x, y, cross(x, y)) }
}

/** Stellt das Skelett in eine Haltung und liefert die Lage aller Knochen. */
export function setBody(pose: Pose): Body {
  const body = {} as Body
  body.pelvis = { p: pose.root, q: pose.turn.pelvis ?? STILL }
  for (const b of ['spine', 'chest', 'neck', 'head', 'clavL', 'clavR', 'hem'] as const)
    body[b] = chain(body[PARENT[b] as Bone], { p: OFFSET[b], q: pose.turn[b] ?? STILL })
  for (const s of ['L', 'R'] as const) {
    const leg = pose.legs[s]
    const hip = chain(body.pelvis, { p: OFFSET[`thigh${s}`], q: STILL }).p
    const k = reach(hip, leg.ankle, THIGH, SHIN, leg.pole)
    // Die Achse des Knies steht senkrecht auf Oberschenkel und Knierichtung.
    const kneeAxis = unit(cross(sub(hip, k.mid), unit(leg.pole)))
    body[`thigh${s}`] = aim(hip, k.mid, kneeAxis)
    body[`shin${s}`] = aim(k.mid, k.end, kneeAxis)
    body[`foot${s}`] = { p: k.end, q: leg.foot }

    const arm = pose.arms[s]
    const shoulder = chain(body[`clav${s}`], { p: OFFSET[`arm${s}`], q: STILL }).p
    const e = reach(shoulder, arm.wrist, UPPER_ARM, FOREARM, arm.pole)
    const elbowAxis = unit(cross(unit(arm.pole), sub(shoulder, e.mid)))
    body[`arm${s}`] = aim(shoulder, e.mid, elbowAxis)
    const fore = aim(e.mid, e.end, elbowAxis)
    body[`hand${s}`] = { p: e.end, q: arm.hand }
    // Dreht sich die Hand um die Längsachse, geht der Unterarm zur Hälfte mit.
    const rel = qMul(qInv(fore.q), arm.hand)
    const twist = 2 * Math.atan2(rel[1], rel[3])
    const half = (Math.atan2(Math.sin(twist), Math.cos(twist)) * 0.5) / 2
    body[`fore${s}`] = { p: fore.p, q: qMul(fore.q, [0, Math.sin(half), 0, Math.cos(half)]) }
    const [knuckle, finger] = arm.curl ?? [0, 0]
    const inward = (deg: number): Quat => turn([0, 0, 1], s === 'L' ? -deg : deg)
    body[`knuckle${s}`] = chain(body[`hand${s}`], { p: OFFSET[`knuckle${s}`], q: inward(knuckle) })
    body[`finger${s}`] = chain(body[`knuckle${s}`], { p: OFFSET[`finger${s}`], q: inward(finger) })
  }
  return body
}

/** Die Grundstellung */
export const REST = Object.fromEntries(BONES.map((b) => [b, { q: STILL, p: JOINT[b] }])) as Body
