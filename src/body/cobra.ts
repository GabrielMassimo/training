// „Kobra".
//
// Der Weg `s`: 0 = flach auf dem Bauch, die Hände liegen neben dem Kopf, 1 = die Hände liegen unter
// den Schultern, 2 = die Brust ist angehoben, das Becken bleibt am Boden.

import { add, clamp01, dot, lerpV, mul, qMul, sub, turn, unit, type Vec } from './math.ts'
import { forSide, hand, holding, KNEE_Y, line, MAT, ON, pelvisAt, track, X, Y, Z, type Motion, type Side } from './motion.ts'
import { setBody, SHIN, THIGH, type Body, type Pose } from './rig.ts'

/** Höhe der Hüftgelenke, wenn das Becken am Boden liegt */
const HIP_Y = 0.118
/** Der Fußrücken liegt auf, die Zehen zeigen nach hinten. */
const FOOT = 148
const ANKLE_Y = 0.052

function body(s: number, breath: number): Body {
  const up = clamp01(s - 1)
  // Das Becken bleibt liegen. Den Bogen machen erst der Brustkorb, dann die Lende.
  const pitch = line([[0, 83], [1, 83], [2, 82]], s)
  const hips: Vec = [0, HIP_Y, 0]

  // Die Beine liegen lang nach hinten, die Knie berühren den Boden.
  const knee: Vec = [0.105, KNEE_Y, -Math.sqrt(THIGH ** 2 - (HIP_Y - KNEE_Y) ** 2 - 0.015 ** 2)]
  const ankle: Vec = [0.112, ANKLE_Y, knee[2] - Math.sqrt(SHIN ** 2 - (KNEE_Y - ANKLE_Y) ** 2 - 0.007 ** 2)]
  const leg = (side: Side): Pose['legs'][Side] => ({
    ankle: forSide(side, ankle),
    pole: forSide(side, [0.05, -1, 0]),
    foot: qMul(turn(Y, side === 'L' ? 3 : -3), turn(X, FOOT)),
  })

  const pose: Pose = {
    root: pelvisAt(hips, pitch),
    turn: {
      pelvis: turn(X, pitch),
      spine: turn(X, line([[0, 10], [0.6, 10], [1, 8], [1.5, -4], [2, -26]], s) - 0.8 * breath),
      chest: turn(X, line([[0, -1], [0.6, -1], [1, -4], [1.5, -19], [2, -28]], s) - 1.4 * breath),
      neck: turn(X, line([[0, 0], [0.6, 0], [1, -4], [1.5, -13], [2, -16]], s)),
      head: turn(X, line([[0, 2], [0.6, 2], [1, -4], [2, -16]], s) + breath),
      clavL: qMul(turn(Y, 8 * up), turn(Z, line([[0, 8], [1, 4], [2, -6]], s))),
      clavR: qMul(turn(Y, -8 * up), turn(Z, -line([[0, 8], [1, 4], [2, -6]], s))),
    },
    legs: { L: leg('L'), R: leg('R') },
    arms: { L: { wrist: [0, 0, 0], pole: X, hand: turn(X, 0) }, R: { wrist: [0, 0, 0], pole: X, hand: turn(X, 0) } },
  }

  // Die Hände: erst neben dem Kopf, dann wandern sie dicht über dem Boden außen herum unter die
  // Schultern, sonst müssten sich die Arme zu stark beugen. Dort bleiben sie.
  const go = clamp01(s)
  const place = add(track([[0, [0.41, 0.021, 0.63]], [0.5, [0.392, 0.021, 0.51]], [1, [0.265, 0.021, 0.4]]], s), [0, 0.024 * Math.sin(Math.PI * go) ** 2, 0])
  const bare = setBody(pose)
  for (const side of ['L', 'R'] as const) {
    const wrist = forSide(side, place)
    // Dorthin sollen die Ellenbogen: erst weit außen am Boden, dann nah an den Rippen und tiefer als der Rücken
    const elbow = forSide(side, track([[0, [0.44, 0.09, 0.39]], [1, [0.3, 0.19, 0.25]], [2, [0.27, 0.2, 0.2]]], s))
    // Der Ellenbogen zeigt genau quer zur Linie von der Schulter zur Hand. Sonst springt der Oberarm um.
    const shoulder = bare[`arm${side}`].p
    const along = unit(sub(wrist, shoulder))
    const out = sub(elbow, shoulder)
    pose.arms[side] = {
      wrist,
      pole: sub(out, mul(along, dot(out, along))),
      hand: hand(side, forSide(side, lerpV([-0.12, 0, 1], [-0.03, 0, 1], go)), [0, -1, 0]),
      curl: [2, 2],
    }
  }
  return setBody(pose)
}

export const cobra: Motion = {
  body,
  keys: [0, 0.25, 0.5, 0.75, 1, 1.33, 1.66, 2],
  end: 2,
  lead: 2900,
  settled: 3600,
  at: holding({ enter: [[800, 0], [2900, 1]], end: 2, push: 3600, parts: [0] }),
  texts: () => [
    'Leg dich auf den Bauch, die Hände unter die Schultern.',
    'Heb langsam die Brust, das Becken bleibt am Boden.',
    'Schultern tief, Ellbogen weich.\nEs zieht vorn an Bauch und Hüfte.',
  ],
  glows: [
    { from: ['chest', [0, 1.24, 0.11]], to: ['spine', [0, 1.09, 0.12]], radius: 0.19, on: ON.shirt },
    { from: ['spine', [0, 1.09, 0.12]], to: ['pelvis', [0, 0.95, 0.13]], radius: 0.19, on: ON.shirt },
    { from: ['pelvis', [0.1, 0.93, 0.1]], to: ['thighL', [0.105, 0.78, 0.09]], radius: 0.09, on: ON.shorts },
    { from: ['pelvis', [-0.1, 0.93, 0.1]], to: ['thighR', [-0.105, 0.78, 0.09]], radius: 0.09, on: ON.shorts },
  ],
  view: { around: 54, above: 10, target: [0, 0.26, 0.01], wide: 1.88, high: 1.22 },
  mat: { ...MAT, z: -0.12, long: 0.98 },
  shade: { middle: [0, 0.2, -0.12], half: 1.2 },
}
