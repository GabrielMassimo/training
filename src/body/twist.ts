// „Drehung im Liegen", gezeichnet für die erste Seite: Die Knie sinken nach links.
//
// Der Weg `s`: 0 = auf dem Rücken, Füße aufgestellt, Arme neben dem Körper, 1 = die Arme liegen
// seitlich, beide Knie sind über der Hüfte, 2 = die Knie liegen links am Boden, der Blick geht nach rechts.

import { add, clamp01, ease, lerpV, mul, qInv, qMul, qRot, slerp, sub, turn, unit, type Quat, type Vec } from './math.ts'
import { forSide, hand, holding, line, MAT, ON, X, Y, Z, type Motion, type Side } from './motion.ts'
import { FOREARM, JOINT, setBody, SHIN, THIGH, UPPER_ARM, type Body, type Pose } from './rig.ts'

/** Hier liegt der Brustkorb. Er bleibt am Boden, das Becken dreht sich unter ihm weg. */
const CHEST: Vec = [0, 0.108, -0.25]

/** Lage eines Rumpfknochens in Rückenlage: um die Längsachse nach links gerollt, dann gekippt (+ = Kopfende höher) */
const lying = (roll: number, tilt: number): Quat => qMul(turn(X, tilt), qMul(turn(Z, -roll), turn(X, -90)))

function body(s: number, breath: number): Body {
  const sink = clamp01(s - 1)
  // Erst gehen die Knie zur Seite, das Becken rollt ihnen nach. Der Brustkorb folgt kaum.
  const legs = line([[1, 0], [1.5, 42], [2, 101]], s) - 1.5 * breath * sink
  const hips = line([[1, 0], [1.5, 26], [2, 68]], s) - 1 * breath * sink
  const waist = hips * 0.56
  const ribs = hips * 0.1
  const high = line([[0, 0.128], [20, 0.155], [35, 0.171], [52, 0.18], [70, 0.187]], hips)
  // So weit muss der Rücken kippen, damit Becken und Brustkorb beide auf dem Boden liegen.
  const tilt = (Math.asin(-(high - 0.128) / 0.25) * 180) / Math.PI
  const pelvis = lying(hips, tilt)
  const spine = lying(waist, tilt)
  const chest = lying(ribs, 0.8 * breath)
  const root = sub(
    sub(CHEST, qRot(spine, sub(JOINT.chest, JOINT.spine))),
    qRot(pelvis, sub(JOINT.spine, JOINT.pelvis)),
  )
  const look = line([[1, 0], [1.4, 8], [2, 28]], s)
  // Der Hinterkopf liegt auf der Matte, auch wenn er zur Seite rollt.
  const neck = lying(-look * 0.4, line([[0, -10], [28, -11]], look))
  const head = lying(-look, line([[0, 1], [28, 0]], look))

  // Die Beine: erst stehen die Füße am Boden, dann kommen die Knie über die Hüfte und sinken gemeinsam zur Seite.
  const lift = ease(0.3, 1, s)
  const up = (line([[0, 58], [0.3, 60], [1, 93], [2, 96]], s) * Math.PI) / 180
  const down = (line([[0, -60], [0.3, -58], [1, -6], [2, -4]], s) * Math.PI) / 180
  const side = turn(Z, -legs)
  const apart = line([[0, 0.2], [0.5, 0.13], [1, 0.11], [2, 0.1]], s)
  const middle = add(root, qRot(pelvis, sub([0, JOINT.thighL[1], 0], JOINT.pelvis)))
  const leg = (which: Side): Pose['legs'][Side] => {
    const sign = which === 'L' ? 0.5 : -0.5
    const hip = add(root, qRot(pelvis, sub(JOINT[`thigh${which}`], JOINT.pelvis)))
    const aimed = add(middle, qRot(side, [sign * apart, THIGH * Math.sin(up), THIGH * Math.cos(up)]))
    const knee = add(hip, mul(unit(sub(aimed, hip)), THIGH))
    // Am Boden legt sich der rechte Fuß auf den linken.
    const close = which === 'L' ? 0.08 : line([[1, 0.08], [2, 0.36]], s)
    const hanging = add(knee, qRot(side, [-sign * apart * close, SHIN * Math.sin(down), SHIN * Math.cos(down)]))
    const standing: Vec = [sign * 0.2, 0.086, middle[2] + 0.365]
    const ankle = lerpV(standing, hanging, lift)
    return { ankle, pole: sub(knee, mul(add(hip, ankle), 0.5)), foot: turn(X, 0) }
  }
  const pose: Pose = {
    root,
    turn: {
      pelvis,
      spine: qMul(qInv(pelvis), spine),
      chest: qMul(qInv(spine), chest),
      neck: qMul(qInv(chest), neck),
      head: qMul(qInv(neck), head),
      hem: turn(X, -line([[0, 0], [0.4, 6], [1, 31], [2, 27]], s)),
    },
    legs: { L: leg('L'), R: leg('R') },
    arms: { L: { wrist: [0, 0, 0], pole: X, hand: turn(X, 0) }, R: { wrist: [0, 0, 0], pole: X, hand: turn(X, 0) } },
  }
  let bare = setBody(pose)
  // In der Luft stehen die Füße locker, fast rechtwinklig zum Unterschenkel.
  for (const which of ['L', 'R'] as const)
    pose.legs[which].foot = slerp(turn(X, 0), qMul(bare[`shin${which}`].q, turn(X, 18)), ease(0.3, 0.75, s))

  // Die Arme gleiten am Boden zur Seite, die Handflächen zeigen nach unten.
  const out = line([[0, 22], [0.75, 86], [2, 86]], s)
  const a = (out * Math.PI) / 180
  const reach = (UPPER_ARM + FOREARM) * 0.993
  bare = setBody(pose)
  for (const which of ['L', 'R'] as const) {
    const shoulder = bare[`arm${which}`].p
    const fall = shoulder[1] - 0.031
    const flat = Math.sqrt(reach * reach - fall * fall)
    const along = forSide(which, [Math.sin(a), 0, Math.cos(a)])
    pose.arms[which] = {
      wrist: [shoulder[0] + along[0] * flat, 0.031, shoulder[2] + along[2] * flat],
      pole: qRot(turn(Y, which === 'L' ? 90 : -90), add(along, [0, -0.5, 0])),
      hand: hand(which, along, [0, -1, 0]),
      curl: [4, 5],
    }
  }
  return setBody(pose)
}

export const twist: Motion = {
  body,
  keys: [0, 0.35, 0.7, 1, 1.2, 1.4, 1.6, 1.8, 2],
  end: 2,
  lead: 4400,
  settled: 3700,
  at: holding({ enter: [[300, 0], [4400, 1]], end: 2, push: 3700, parts: [0, 2200] }),
  texts: (second) => {
    const [to, from] = second ? ['rechts', 'links'] : ['links', 'rechts']
    return [
      'Leg dich auf den Rücken, die Arme seitlich auf den Boden.',
      'Heb beide Knie über die Hüfte.',
      `Lass die Knie langsam nach ${to} sinken, die Schultern bleiben am Boden.`,
      `Schau nach ${from} und atme ruhig.\nEs zieht ${from} an Rücken und Gesäß.`,
    ]
  },
  glows: [
    { from: ['spine', [-0.1, 1.1, -0.1]], to: ['pelvis', [-0.12, 0.97, -0.11]], radius: 0.1, on: ON.shirt },
    { from: ['pelvis', [-0.12, 0.95, -0.11]], to: ['thighR', [-0.14, 0.89, -0.07]], radius: 0.1, on: ON.shorts + ON.shirt },
  ],
  view: { around: -46, above: 36, target: [-0.06, 0.03, -0.17], wide: 2.04, high: 1.16 },
  mat: { ...MAT, z: -0.2 },
  shade: { middle: [0, 0.2, -0.2], half: 1.25 },
}
