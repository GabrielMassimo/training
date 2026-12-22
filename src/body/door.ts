// „Brust am Türrahmen", gezeichnet für die erste Seite: linker Arm am Rahmen.
//
// Der Weg `s`: 0 = im Stehen, Arme hängen, 1 = der Unterarm liegt am Rahmen, 2 = ein kleiner
// Schritt nach vorn, der Körper dreht sich leicht vom Arm weg.

import { add, clamp01, ease, lerp, lerpV, mul, qMul, qRot, slerp, sub, turn, type Vec } from './math.ts'
import { forSide, hand, holding, line, ON, track, X, Y, Z, type Motion, type Side } from './motion.ts'
import { JOINT, setBody, UPPER_ARM, type Body, type Pose } from './rig.ts'

/** Vorderkante des Unterarms: Dort beginnt der Rahmen. */
const FRAME_Z = 0.035
/** Ellenbogen und Handgelenk am Rahmen */
const ELBOW: Vec = [0.447, 1.415, FRAME_Z - 0.037]
const WRIST: Vec = [0.442, 1.664, FRAME_Z - 0.026]
/** Innenkante des Pfostens. Der Unterarm liegt nur halb dahinter, so bleibt er von vorn zu sehen. */
const EDGE = 0.447

function body(s: number, breath: number): Body {
  const step = clamp01(s - 1)
  const yaw = -20 * ease(0, 1, step) * (1 - 0.06 * breath)
  const lean = 3 * step
  const pelvis = qMul(turn(Y, yaw * 0.7), turn(X, lean * 0.4))
  const forward = line([[0, 0], [1, 0], [1.5, 0.07], [2, 0.135]], s)
  const height = JOINT.pelvis[1] - line([[0, 0.006], [1, 0.006], [1.5, 0.012], [2, 0.022]], s)
  const leg = (side: Side, ankle: Vec, heel: number): Pose['legs'][Side] => ({
    ankle,
    pole: forSide(side, [0.1, 0, 1]),
    foot: qMul(turn(Y, side === 'L' ? 6 : -6), turn(X, heel)),
  })
  const pose: Pose = {
    root: [0, height, forward],
    turn: {
      pelvis,
      spine: qMul(turn(Y, yaw * 0.15), turn(X, lean * 0.3)),
      chest: qMul(turn(Y, yaw * 0.15), turn(X, -2 * step - 1.4 * breath)),
      neck: turn(Y, -yaw * 0.25),
      head: turn(Y, -yaw * 0.2),
      clavL: qMul(turn(Y, 9 * step), turn(Z, 7 * ease(0.2, 1, s) + 1.2 * breath)),
      clavR: turn(Z, -1.2 * breath),
    },
    legs: {
      L: leg('L', [0.105, JOINT.footL[1], 0], 0),
      R: leg('R', track([[1, [-0.105, JOINT.footL[1], 0]], [1.45, [-0.11, 0.125, 0.15]], [2, [-0.11, JOINT.footL[1], 0.27]]], s), line([[1, 0], [1.35, 14], [1.8, -4], [2, 0]], s)),
    },
    arms: { L: { wrist: [0, 0, 0], pole: X, hand: turn(X, 0) }, R: { wrist: [0, 0, 0], pole: X, hand: turn(X, 0) } },
  }

  // Liegt der Unterarm am Rahmen, bleibt der Ellenbogen dort. Der Körper steht so weit daneben,
  // dass der Oberarm genau dazwischen passt.
  for (let i = 0; i < 6; i++) {
    const shoulder = setBody(pose).armL.p
    const d = sub(ELBOW, shoulder)
    const side = Math.sqrt(Math.max(0, UPPER_ARM ** 2 - d[1] ** 2 - d[2] ** 2))
    pose.root = [pose.root[0] + d[0] - side, pose.root[1], pose.root[2]]
  }

  const bare = setBody(pose)
  const c = bare.chest
  const shoulder = bare.armL.p
  const hang = (side: Side): Vec => add(c.p, qRot(c.q, forSide(side, [0.232, -0.305, 0.03])))
  const palmHang = (side: Side) =>
    hand(side, qRot(c.q, forSide(side, [-0.05, -1, 0.14])), qRot(c.q, forSide(side, [-1, 0.05, -0.2])))
  // Der Arm geht seitlich hoch. Der Unterarm klappt dabei vorn herum nach oben, nicht durch die Wand.
  const raise = ease(0.05, 0.92, s)
  const swing = (lerp(-84, 0, raise) * Math.PI) / 180
  const free: Vec = add(shoulder, mul([Math.cos(swing) * 0.985, Math.sin(swing), lerp(0.02, -0.06, raise)], UPPER_ARM))
  const elbow = lerpV(free, ELBOW, ease(0.6, 1, s))
  const bent = (lerp(-88, 92, ease(0.05, 0.58, s)) * Math.PI) / 180
  const wristFree = add(elbow, mul([-0.12 * Math.cos(bent), Math.sin(bent), Math.cos(bent)], 0.249))
  const wrist = lerpV(lerpV(hang('L'), wristFree, ease(0, 0.25, s)), WRIST, ease(0.6, 1, s))
  pose.arms.L = {
    wrist,
    pole: lerpV([0.25, 0, -1], sub(elbow, mul(add(shoulder, wrist), 0.5)), ease(0, 0.2, s)),
    // Die Hand folgt dem Unterarm, die Handfläche dreht sich oben nach vorn an den Rahmen.
    hand: slerp(
      palmHang('L'),
      hand('L', [0.02, Math.sin(bent), Math.cos(bent)], lerpV([-1, 0, 0], [0, 0, 1], ease(0.4, 0.85, s))),
      ease(0, 0.2, s),
    ),
    curl: [5 * (1 - raise), 8 * (1 - raise)],
  }
  pose.arms.R = { wrist: hang('R'), pole: [-0.25, 0, -1], hand: palmHang('R'), curl: [8, 12] }
  return setBody(pose)
}

const POST = 0.1
const DEEP = 0.1
const OPEN = 0.9
const HIGH = 2.02
export const door: Motion = {
  body,
  keys: [0, 0.2, 0.4, 0.6, 0.8, 1, 1.5, 2],
  end: 2,
  lead: 4300,
  settled: 3200,
  at: holding({ enter: [[700, 0], [4300, 1]], end: 2, push: 3200, parts: [0] }),
  texts: (second) => {
    const side = second ? 'rechten' : 'linken'
    return [
      `Leg den ${side} Unterarm an den Türrahmen, der Ellbogen ist auf Schulterhöhe.`,
      'Mach einen kleinen Schritt nach vorn und dreh dich leicht weg.',
      `Halte die Position und atme ruhig.\nEs zieht ${second ? 'rechts' : 'links'} an der Brust.`,
    ]
  },
  glows: [
    { from: ['chest', [0.05, 1.34, 0.105]], to: ['chest', [0.145, 1.385, 0.075]], radius: 0.085, on: ON.shirt },
    { from: ['chest', [0.145, 1.385, 0.075]], to: ['armL', [0.185, 1.37, 0.045]], radius: 0.07, on: ON.shirt },
  ],
  view: { around: -26, above: 5, target: [0.03, 0.87, 0.05], wide: 1.3, high: 2.05 },
  mat: null,
  shade: { middle: [0, 0.85, 0.05], half: 1.3 },
  boxes: [
    [[EDGE, 0, FRAME_Z], [EDGE + POST, HIGH, FRAME_Z + DEEP]],
    [[EDGE - OPEN - POST, 0, FRAME_Z], [EDGE - OPEN, HIGH, FRAME_Z + DEEP]],
    [[EDGE - OPEN - POST, HIGH, FRAME_Z], [EDGE + POST, HIGH + POST, FRAME_Z + DEEP]],
  ],
}
