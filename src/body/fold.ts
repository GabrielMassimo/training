// „Vorbeuge im Sitzen".
//
// Der Weg `s`: 0 = locker im Sitzen, 1 = aufrecht mit langem Rücken, 2 = nach vorn geneigt.

import { add, clamp01, lerpV, mul, qRot, slerp, sub, turn, unit, type Vec } from './math.ts'
import { forSide, hand, holding, line, MAT, ON, pelvisAt, X, Z, type Motion, type Side } from './motion.ts'
import { setBody, type Body, type Pose } from './rig.ts'

const HIPS: Vec = [0, 0.092, 0]
const ANKLE: Vec = [0.11, 0.068, 0.806]

function body(s: number, breath: number): Body {
  const fold = clamp01(s - 1)
  const pitch = line([[0, -13], [1, -3], [2, 34]], s) - 1.3 * breath * fold
  const leg = (side: Side): Pose['legs'][Side] => ({
    ankle: forSide(side, ANKLE),
    pole: forSide(side, [0.16, 1, 0]),
    foot: turn(X, -74),
  })
  const pose: Pose = {
    root: pelvisAt(HIPS, pitch),
    turn: {
      pelvis: turn(X, pitch),
      spine: turn(X, line([[0, 13], [1, 3], [2, 10]], s)),
      chest: turn(X, line([[0, 11], [1, 0], [2, 9]], s) - breath),
      neck: turn(X, line([[0, 4], [1, 2], [2, -2]], s)),
      head: turn(X, line([[0, 8], [1, 2], [2, 2]], s)),
      hem: turn(X, -line([[0, 20], [1, 20], [2, 34]], s)),
      clavL: turn(Z, 1.5 * breath),
      clavR: turn(Z, -1.5 * breath),
    },
    legs: { L: leg('L'), R: leg('R') },
    arms: { L: { wrist: [0, 0, 0], pole: X, hand: turn(X, 0) }, R: { wrist: [0, 0, 0], pole: X, hand: turn(X, 0) } },
  }
  // Die Hände gleiten auf den Beinen: von den Oberschenkeln über die Knie zu den Schienbeinen.
  const bare = setBody(pose)
  for (const side of ['L', 'R'] as const) {
    const thigh = bare[`thigh${side}`]
    const shin = bare[`shin${side}`]
    const on = (f: typeof thigh, at: Vec) => add(f.p, qRot(f.q, forSide(side, at)))
    const lay = (f: typeof thigh, fingers: Vec, palm: Vec) =>
      hand(side, qRot(f.q, forSide(side, fingers)), qRot(f.q, forSide(side, palm)))
    const spots: [number, Vec][] = [
      [0, on(thigh, [0.012, -0.21, 0.104])],
      [1, on(thigh, [0.012, -0.29, 0.09])],
      [1.5, add(on(shin, [0.02, -0.02, 0.085]), [0, 0.02, 0])],
      [2, on(shin, [0.026, -0.215, 0.066])],
    ]
    const i = Math.max(0, spots.findIndex((_, n) => n + 1 === spots.length || s <= spots[n + 1][0]))
    const [a, b] = [spots[Math.min(i, spots.length - 2)], spots[Math.min(i + 1, spots.length - 1)]]
    const wrist = lerpV(a[1], b[1], clamp01((s - a[0]) / (b[0] - a[0])))
    pose.arms[side] = {
      wrist,
      pole: unit(add(forSide(side, [0.8, 0, 0]), mul(sub([0, 0.25, 0], [0, 0, 0.5]), 1))),
      hand: slerp(lay(thigh, [-0.12, -1, -0.1], [-0.1, 0.1, -1]), lay(shin, [-0.2, -1, -0.12], [-0.35, 0.1, -1]), clamp01((s - 1.1) / 0.6)),
      curl: [6 + 8 * fold, 8 + 10 * fold],
    }
  }
  return setBody(pose)
}

export const fold: Motion = {
  body,
  keys: [0, 0.5, 1, 1.33, 1.66, 2],
  end: 2,
  lead: 3400,
  settled: 3600,
  at: holding({ enter: [[900, 0], [3400, 1]], end: 2, push: 3600, parts: [0] }),
  texts: () => [
    'Setz dich aufrecht hin, die Beine nach vorn, die Knie leicht gebeugt.',
    'Neig dich mit langem Rücken nach vorn, ohne zu ziehen.',
    'Halte die Position und atme ruhig.\nEs zieht hinten an den Beinen.',
  ],
  glows: (['L', 'R'] as const).flatMap((side) => [
    { from: [`thigh${side}`, forSide(side, [0.125, 0.86, -0.06])], to: [`thigh${side}`, forSide(side, [0.118, 0.54, -0.045])], radius: 0.085, on: ON.shorts + ON.legs },
    { from: [`shin${side}`, forSide(side, [0.112, 0.46, -0.04])], to: [`shin${side}`, forSide(side, [0.108, 0.33, -0.05])], radius: 0.06, on: ON.legs },
  ]) as Motion['glows'],
  view: { around: 58, above: 13, target: [0, 0.38, 0.36], wide: 1.5, high: 1.24 },
  mat: { ...MAT, z: 0.36 },
  shade: { middle: [0, 0.35, 0.35], half: 1.1 },
}
