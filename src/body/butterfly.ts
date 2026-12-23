// „Schmetterling im Sitzen".
//
// Der Weg `s`: 0 = locker im Sitzen, Füße aufgestellt, Hände auf den Knien, 1 = die Fußsohlen liegen
// aneinander, die Knie sind außen, die Hände halten die Füße, 2 = mit langem Rücken nach vorn geneigt.

import { add, clamp01, ease, lerpV, mul, qMul, slerp, sub, turn, unit, type Vec } from './math.ts'
import { forSide, hand, holding, line, MAT, ON, pelvisAt, track, X, Y, Z, type Motion, type Side } from './motion.ts'
import { setBody, type Body, type Pose } from './rig.ts'

/** So hoch liegt das Fußgelenk über der Sohle. Aneinandergelegt sind die Füße so weit von der Mitte weg. */
const SOLE = 0.0855
/** So weit über dem Kniegelenk liegt die Hand auf. */
const KNEE_TOP = 0.069

function body(s: number, breath: number): Body {
  const lean = clamp01(s - 1)
  const pitch = line([[0, -17], [0.5, -8], [1, 10], [2, 34]], s) - 1.3 * breath * lean
  // So weit sind die Knie nach außen gesunken: 0 = senkrecht nach oben, 90 = am Boden
  const open = line([[0, 9], [0.15, 13], [0.75, 58], [1, 62], [2, 71]], s) - 1.8 * breath * lean
  // So weit ist die Fußsohle zur Mitte gedreht: 0 = am Boden, 90 = an der anderen Sohle
  const roll = line([[0, 0], [0.15, 6], [0.7, 86], [0.85, 90], [2, 90]], s)
  const r = (roll * Math.PI) / 180
  const ankle: Vec = [
    SOLE * Math.sin(r) + 0.036 * Math.cos(r) + 0.07 * (1 - ease(0, 0.75, s)),
    line([[0, 0.0855], [20, 0.096], [45, 0.095], [70, 0.075], [90, 0.052]], roll),
    line([[0, 0.6], [0.8, 0.355], [1, 0.34], [2, 0.34]], s),
  ]
  const o = (open * Math.PI) / 180
  const leg = (side: Side): Pose['legs'][Side] => ({
    ankle: forSide(side, ankle),
    pole: forSide(side, [Math.sin(o), Math.cos(o), 0]),
    foot: turn(Z, side === 'L' ? -roll : roll),
  })
  // Zum Greifen gehen die Schultern ein wenig nach vorn.
  const reach = ease(0.5, 1, s)
  const blade = (sign: number) => qMul(turn(Y, -sign * 12 * reach), turn(Z, sign * (1.5 * breath - 3 * reach)))
  // Kippt das Becken nach vorn, sitzt man flacher auf: Die Hüfte kommt etwas tiefer.
  const hips: Vec = [0, line([[0, 0.092], [0.5, 0.085], [1, 0.071], [2, 0.071]], s), 0]
  const pose: Pose = {
    root: pelvisAt(hips, pitch),
    turn: {
      pelvis: turn(X, pitch),
      spine: turn(X, line([[0, 15], [1, 2], [2, 3]], s)),
      chest: turn(X, line([[0, 11], [1, 0], [2, 1]], s) - breath),
      neck: turn(X, line([[0, 2], [1, -1], [2, -11]], s)),
      head: turn(X, line([[0, 2], [1, -1], [2, -9]], s)),
      hem: turn(X, -line([[0, 40], [1, 26], [2, 36]], s)),
      clavL: blade(1),
      clavR: blade(-1),
    },
    legs: { L: leg('L'), R: leg('R') },
    arms: { L: { wrist: [0, 0, 0], pole: X, hand: turn(X, 0) }, R: { wrist: [0, 0, 0], pole: X, hand: turn(X, 0) } },
  }
  // Die Hände liegen erst auf den Knien und gehen mit ihnen nach außen. Dann gleiten sie über den
  // Unterschenkeln nach innen und fassen die Füße von oben.
  const bare = setBody(pose)
  const go = ease(0.45, 0.98, s)
  for (const side of ['L', 'R'] as const) {
    const knee = bare[`shin${side}`].p
    const ahead = unit(forSide(side, [0.1 + 0.5 * Math.sin(o), -0.7, 1]))
    const palm = unit(sub([0, -1, 0], mul(ahead, -ahead[1])))
    const onKnee = sub(sub(knee, mul(palm, KNEE_TOP)), mul(ahead, 0.05))
    const onFoot = add(forSide(side, ankle), forSide(side, [0.006, 0.079, 0.026]))
    const over = add(lerpV(onKnee, onFoot, 0.5), [0, 0.045, 0.01])
    pose.arms[side] = {
      wrist: track([[0, onKnee], [0.5, over], [1, onFoot]], go),
      pole: unit(lerpV(forSide(side, [0.5, -0.8, -0.5]), forSide(side, [1, 0.1, -0.3]), go)),
      hand: slerp(
        hand(side, ahead, palm),
        hand(side, forSide(side, [-0.115, -1.36, 1]), forSide(side, [-0.654, -0.664, 0.2])),
        ease(0.2, 1, go),
      ),
      curl: [14 - 2 * go, 20 - 6 * go],
    }
  }
  return setBody(pose)
}

export const butterfly: Motion = {
  body,
  keys: [0, 0.25, 0.5, 0.75, 1, 1.5, 2],
  end: 2,
  lead: 4400,
  settled: 3400,
  at: holding({ enter: [[400, 0], [4400, 1]], end: 2, push: 3400, parts: [0, 2400] }),
  texts: () => [
    'Setz dich hin und leg die Fußsohlen aneinander.',
    'Lass die Knie nach außen sinken und fass deine Füße.',
    'Neig dich mit langem Rücken ein wenig nach vorn.',
    'Halte die Position und atme ruhig.\nEs zieht innen an den Oberschenkeln.',
  ],
  glows: (['L', 'R'] as const).map((side) => (
    { from: [`thigh${side}`, forSide(side, [0.045, 0.84, -0.01])], to: [`thigh${side}`, forSide(side, [0.045, 0.59, -0.02])], radius: 0.08, on: ON.shorts + ON.legs }
  )) as Motion['glows'],
  view: { around: 38, above: 22, target: [0, 0.355, 0.2], wide: 1.5, high: 1.32 },
  mat: { ...MAT, z: 0.3 },
  shade: { middle: [0, 0.35, 0.1], half: 1.1 },
}
