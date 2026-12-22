// Die Bewegung „Hüftbeuger im Ausfallschritt", gezeichnet für die erste Seite: linkes Knie am Boden.
//
// Der Weg `s` läuft von 0 bis 3:
//   0 = aufrecht auf beiden Knien, 1 = rechter Fuß steht vorn, 2 = Hände liegen, 3 = in der Dehnung.
// `lungeBody` rechnet daraus die Haltung, `lungeAt` legt fest, wann welcher Teil läuft.

import {
  add, clamp01, cross, ease, lerp, lerpV, mul, qAxes, qMul, qRot, slerp, sub, turn, unit,
  type Quat, type Vec,
} from './math.ts'
import { JOINT, setBody, SHIN, THIGH, type Body, type Pose } from './rig.ts'

/** Ein Wert, der weich durch feste Punkte läuft: [Weg, Wert] */
function track(keys: [number, Vec][], s: number): Vec {
  if (s <= keys[0][0]) return keys[0][1]
  const last = keys.length - 1
  if (s >= keys[last][0]) return keys[last][1]
  const i = keys.findIndex((_, n) => n < last && s < keys[n + 1][0])
  const [s0, a] = keys[i]
  const [s1, b] = keys[i + 1]
  const slope = (n: number): Vec =>
    n === 0 || n === last
      ? [0, 0, 0]
      : mul(sub(keys[n + 1][1], keys[n - 1][1]), 1 / (keys[n + 1][0] - keys[n - 1][0]))
  const h = s1 - s0
  const t = (s - s0) / h
  const ma = mul(slope(i), h)
  const mb = mul(slope(i + 1), h)
  const t2 = t * t
  const t3 = t2 * t
  return add(
    add(mul(a, 2 * t3 - 3 * t2 + 1), mul(ma, t3 - 2 * t2 + t)),
    add(mul(b, -2 * t3 + 3 * t2), mul(mb, t3 - t2)),
  )
}

const X: Vec = [1, 0, 0]
const Y: Vec = [0, 1, 0]
const Z: Vec = [0, 0, 1]

/** Höhe des Kniegelenks, wenn das Knie auf der Matte liegt */
const KNEE_Y = 0.057
const KNEE_L: Vec = [0.1, KNEE_Y, 0]
const KNEE_R: Vec = [-0.1, KNEE_Y, 0]
/** Fuß flach nach hinten abgelegt */
const LYING = 157
const shinBack: Vec = unit([0, 0.022, -SHIN])

/** Lage einer Hand: Finger zeigen nach `fingers`, die Handfläche liegt auf `palm`. */
const hand = (side: 'L' | 'R', fingers: Vec, palm: Vec): Quat => {
  const y = mul(unit(fingers), -1)
  const out = side === 'L' ? mul(palm, -1) : palm
  const x = unit(sub(out, mul(y, out[0] * y[0] + out[1] * y[1] + out[2] * y[2])))
  return qAxes(x, y, cross(x, y))
}

/** Die Haltung am Punkt `s` des Wegs. `breath`: 0 = ausgeatmet, 1 = eingeatmet */
export function lungeBody(s: number, breath: number): Body {
  const step = clamp01(s)
  const push = clamp01(s - 2)
  /** Mitten im Schritt trägt das linke Knie allein */
  const shift = Math.sin(Math.PI * clamp01(step * 1.02))

  // Das Becken: Es hängt über den linken Oberschenkel am Knie, das am Boden liegt.
  const tilt = lerp(lerp(2, 5, step), -7, push) + 5 * shift
  const list = -3.5 * shift
  const yaw = lerp(0, 5, step) * (1 - push * 0.5)
  const pelvis = qMul(qMul(turn(Y, yaw), turn(Z, list)), turn(X, tilt))
  const lean = track(
    [[0, [1, 0, 0]], [0.5, [-1.5, 3, 0]], [1, [3, 0.5, 0]], [2, [5, 0, 0]], [3, [37, 0, 0]]],
    s,
  )
  const give = push * breath * 1.6
  const up = qRot(qMul(turn(Z, -lean[1] * 0.9), turn(X, lean[0] - give)), Y)
  const hipL = add(KNEE_L, mul(up, THIGH))
  const root = sub(hipL, qRot(pelvis, sub(JOINT.thighL, JOINT.pelvis)))

  // Der Rumpf gleicht das Becken aus und bleibt aufrecht.
  const breathe = breath * 1.4
  const bend = -tilt * 0.42 + lerp(0, 1.2, step) - 2.2 * push
  const spine = qMul(turn(Z, -list * 0.6), turn(X, bend))
  const chest = qMul(qMul(turn(Y, -yaw * 0.7), turn(Z, -list * 0.5)), turn(X, bend - breathe))
  const look = track([[0, [3, 0, 0]], [0.45, [17, -7, 0]], [1, [15, -5, 0]], [2, [10, -3, 0]], [3, [1, 0, 0]]], s)
  const neck = qMul(turn(Y, look[1] * 0.5), turn(X, look[0] * 0.45 + breathe * 0.6))
  const head = qMul(turn(Y, look[1] * 0.5), turn(X, look[0] * 0.55 - tilt * 0.1))
  const lift = breath * 1.6

  // Das rechte Bein: erst kniet es, dann schwingt es nach vorn und steht.
  const lying: Vec = add(KNEE_R, mul(shinBack, SHIN))
  const ankleR = track(
    [
      [0, lying],
      [0.24, [-0.105, 0.17, -0.31]],
      [0.5, [-0.128, 0.215, 0.03]],
      [0.78, [-0.128, 0.17, 0.42]],
      [1, [-0.12, 0.085, 0.555]],
    ],
    step,
  )
  const footTurn = track([[0, [LYING, 0, 0]], [0.24, [112, 0, 0]], [0.5, [44, 0, 0]], [0.8, [-6, 4, 0]], [1, [0, 5, 0]]], step)
  const hipR = add(root, qRot(pelvis, sub(JOINT.thighR, JOINT.pelvis)))
  const kneel = sub(KNEE_R, mul(add(hipR, lying), 0.5))
  const forward: Vec = [-0.09, 0.55, 1]
  const poleR = lerpV(unit(kneel), unit(forward), ease(0.05, 0.4, step))

  const ankleL = add(KNEE_L, mul(shinBack, SHIN))
  const poleL = sub(KNEE_L, mul(add(hipL, ankleL), 0.5))

  const pose: Pose = {
    root,
    turn: {
      pelvis,
      spine,
      chest,
      neck,
      head,
      clavL: turn(Z, lift),
      clavR: turn(Z, -lift),
    },
    legs: {
      L: { ankle: ankleL, pole: poleL, foot: turn(X, LYING) },
      R: { ankle: ankleR, pole: poleR, foot: qMul(turn(Y, -footTurn[1]), turn(X, footTurn[0])) },
    },
    arms: {
      L: { wrist: [0, 0, 0], pole: X, hand: turn(X, 0) },
      R: { wrist: [0, 0, 0], pole: X, hand: turn(X, 0) },
    },
  }

  // Die Arme hängen erst. Dann legt sich die linke Hand an die Hüfte, die rechte aufs vordere Knie.
  // Beide Ziele hängen am Körper und wandern deshalb mit, wenn sich das Becken bewegt.
  const bare = setBody(pose)
  const c = bare.chest
  const swing = Math.sin(Math.PI * step)
  // Kommt das rechte Bein hoch, macht der rechte Arm Platz.
  const clear = ease(0.12, 0.45, s)
  const hang = (x: number, z: number): Vec =>
    add(c.p, qRot(c.q, [x, -0.31 + 0.004 * lift, 0.045 + z]))
  const hangL = hang(0.225 + 0.05 * swing, -0.02 + 0.1 * swing)
  const hangR = hang(-0.225 - 0.12 * clear, 0.02 + 0.03 * clear)
  const palmHangL = hand('L', qRot(c.q, [-0.06, -1, 0.16]), qRot(c.q, [-1, 0.05, -0.12]))
  const palmHangR = hand('R', qRot(c.q, [0.06, -1, 0.16]), qRot(c.q, [1, 0.05, -0.12]))

  const p = bare.pelvis
  const onHip = add(p.p, qRot(p.q, [0.222, 0.062, -0.085]))
  const palmHip = hand('L', qRot(p.q, [-0.27, -0.28, 0.92]), qRot(p.q, [-0.95, -0.06, -0.3]))
  const goL = ease(0.95, 1.95, s)
  const arcL = Math.sin(Math.PI * goL)

  const t = bare.thighR
  const onKnee = add(t.p, qRot(t.q, [0.004, -0.278, 0.112]))
  const palmKnee = hand('R', qRot(t.q, [0.06, -1, -0.16]), qRot(t.q, [0, 0.16, -1]))
  const goR = ease(0.5, 1.45, s)
  const arcR = Math.sin(Math.PI * goR)

  pose.arms.L = {
    wrist: add(lerpV(hangL, onHip, goL), [0.075 * arcL, 0.02 * arcL, 0.03 * arcL]),
    pole: lerpV([0.25, 0, -1], qRot(p.q, [0.85, 0.05, -0.62]), goL),
    hand: slerp(palmHangL, palmHip, goL),
  }
  pose.arms.R = {
    wrist: add(lerpV(hangR, onKnee, goR), [-0.07 * arcR, 0.12 * arcR, 0]),
    pole: lerpV([-0.25, 0, -1], [-0.75, -0.35, -0.6], goR),
    hand: slerp(palmHangR, palmKnee, goR),
  }
  return setBody(pose)
}

/** Länge des Wegs */
export const LUNGE_END = 3

/** An diesen Punkten des Wegs berechnet das Bauskript Falten, Gelenke und Schatten genau. */
export const LUNGE_KEYS = [0, 0.16, 0.32, 0.5, 0.68, 0.84, 1, 1.5, 2, 2.5, 3]

// ---------------------------------------------------------------- Ablauf der Vorführung

/** Wann welcher Teil beginnt, in Millisekunden */
const T = { step: 1100, hands: 3500, rest: 4900, push: 5500, hold: 8300, back: 17300, end: 21600, loop: 22600 }
/** Ein ruhiger Atemzug, ein und aus */
const BREATH_MS = 6000

/** Dauer eines Durchlaufs */
export const LUNGE_MS = T.loop
/** Ab hier steht die Figur in der Dehnung. Dort beginnt die Ansicht bei „Bewegung reduzieren". */
export const LUNGE_STILL_MS = T.hold

/** Wo die Vorführung nach so vielen Millisekunden steht */
export function lungeAt(ms: number): { way: number; breath: number; glow: number; step: number } {
  const t = ms % T.loop
  // Schritt und Hände gehen ohne Halt ineinander über.
  const forward = track([[T.step, [0, 0, 0]], [T.hands, [1.02, 0, 0]], [T.rest, [2, 0, 0]]], t)[0]
  const back = track([[T.back, [3, 0, 0]], [T.back + 1500, [2, 0, 0]], [T.back + 2300, [1.15, 0, 0]], [T.end, [0, 0, 0]]], t)[0]
  const way = t < T.push ? forward : t < T.back ? 2 + ease(T.push, T.hold, t) : back
  const breath = t > T.hold && t < T.back ? 0.5 - 0.5 * Math.cos(((t - T.hold) / BREATH_MS) * 2 * Math.PI) : 0
  const calm = t < T.back ? breath : breath * (1 - ease(T.back, T.back + 900, t))
  // Beim Ausatmen geht es tiefer in die Dehnung, dann leuchtet es am stärksten.
  const glow = clamp01((way - 2.15) / 0.85) * (1 - 0.35 * calm)
  const step = t < T.step ? 0 : t < T.hands - 300 ? 1 : t < T.push - 100 ? 2 : t < T.hold ? 3 : t < T.back ? 4 : 5
  return { way: Math.max(0, Math.min(LUNGE_END, way)), breath: calm, glow, step }
}

/** Was bei jedem Teil zu tun ist. `second` = rechtes Knie am Boden */
export function lungeSteps(second: boolean): string[] {
  const [down, front] = second ? ['rechte', 'linke'] : ['linke', 'rechte']
  return [
    'Knie dich aufrecht auf die Matte.',
    `Stell den ${front}n Fuß nach vorn.`,
    `Leg die ${front} Hand aufs Knie, die ${down} an die Hüfte.`,
    'Schieb das Becken nach vorn, der Oberkörper bleibt aufrecht.',
    `Halte die Position und atme ruhig. Es zieht vorn an der ${down}n Hüfte.`,
    'Komm langsam zurück.',
  ]
}
