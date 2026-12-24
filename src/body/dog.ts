// „Herabschauender Hund".
//
// Der Weg `s`: 0 = auf Händen und Knien, 1 = die Zehen sind aufgestellt, 2 = Gesäß hinten oben,
// Arme und Rücken eine lange Linie. Die Hände bleiben immer an ihrem Platz, die Zehen ab 1.

import { add, clamp01, ease, len, lerp, qMul, qRot, sub, turn, type Vec } from './math.ts'
import { forSide, hand, holding, KNEE_Y, line, MAT, ON, pelvisAt, X, Y, Z, type Motion, type Side } from './motion.ts'
import { JOINT, setBody, SHIN, THIGH, type Body, type Pose } from './rig.ts'

/** Abstand der Knie und Füße von der Mitte */
const APART = 0.1
/** Die Hände liegen eine halbe Handlänge vor den Schultern, sonst wäre die Linie bis zum Gesäß zu kurz. */
const WRIST: Vec = [0.18, 0.021, 0.545]
/** Vom Fußgelenk zum Ballen der großen Zehe. Um ihn rollt der Fuß ab, deshalb bleibt er gleich hoch. */
const TOE: Vec = [0, 0.0175 - JOINT.footL[1], 0.166]
const TOE_Y = 0.0175
/** So steht der Fuß, in Grad: abgelegt, auf den Zehen, Ferse fast am Boden */
const LAID = 138
const TIPTOE = 78
const SUNK = 11
/** So weit sind die Schultern am Ende geöffnet, in Grad. 180 wäre eine gerade Linie. */
const OPEN = 168

/** Wo das Fußgelenk ist, wenn die Zehen bei `z` stehen und der Fuß um `deg` gekippt ist */
const overToes = (z: number, deg: number): Vec => sub([0, TOE_Y, z], qRot(turn(X, deg), TOE))
/** Dasselbe, solange das Knie bei z = 0 am Boden liegt: So weit reicht der Unterschenkel nach hinten. */
function behindKnee(deg: number): Vec {
  const y = overToes(0, deg)[1]
  return [0, y, -Math.sqrt(SHIN ** 2 - (y - KNEE_Y) ** 2)]
}

/** Dritte Seite eines Dreiecks aus zwei Seiten und dem Winkel dazwischen, in Grad */
const across = (a: number, b: number, deg: number) => Math.sqrt(a * a + b * b - 2 * a * b * Math.cos((deg * Math.PI) / 180))
const between = (a: number, b: number, c: number) => (Math.acos((a * a + b * b - c * c) / (2 * a * b)) * 180) / Math.PI

/** Die Hüfte im Vierfüßlerstand */
const START: Vec = [0, KNEE_Y + THIGH, 0]
/** Hier stehen die Zehen, sobald sie aufgestellt sind. */
const TOE_Z = sub(behindKnee(TIPTOE), overToes(0, TIPTOE))[2]
const HANDS: Vec = [0, WRIST[1], WRIST[2]]
/** So weit ist die Hüfte dort von Füßen und Händen entfernt. */
const LEG_FROM = len(sub(START, behindKnee(TIPTOE)))
const REACH_FROM = len(sub(START, HANDS))

/** Der Punkt mit dem Abstand `ra` von `a` und `rb` von `b`, oberhalb der beiden */
function meet(a: Vec, ra: number, b: Vec, rb: number): Vec {
  const [dy, dz] = [b[1] - a[1], b[2] - a[2]]
  const d = Math.hypot(dy, dz)
  const along = (ra * ra - rb * rb + d * d) / (2 * d)
  const up = Math.sqrt(Math.max(0, ra * ra - along * along))
  return [0, a[1] + (dy * along + dz * up) / d, a[2] + (dz * along - dy * up) / d]
}

/**
 * Der Rumpf aus der Sicht des Beckens: wie Lende, Brustkorb und Schulterblätter gedreht sind, dazu
 * von der Seite gesehen Richtung und Länge von der Hüfte zur Schulter und die Länge des Arms.
 */
function trunk(s: number, breath: number) {
  const lift = clamp01(s - 1)
  const spine = turn(X, line([[0, -3], [1, -3], [1.5, 4], [2, 2]], s))
  const chest = turn(X, line([[0, -3], [1, -3], [1.5, 0], [2, -5]], s) - breath)
  // Gehen die Arme über den Kopf, wandern die Schulterblätter nach oben und hinten mit.
  const blade = (sign: number) => qMul(turn(Y, sign * 9 * lift), turn(Z, sign * line([[0, 0], [1, 0], [2, 17]], s)))
  const c = qMul(spine, chest)
  const shoulder = [
    sub(JOINT.spine, [0, JOINT.thighL[1], JOINT.thighL[2]]),
    qRot(spine, sub(JOINT.chest, JOINT.spine)),
    qRot(c, sub(JOINT.clavL, JOINT.chest)),
    qRot(qMul(c, blade(1)), sub(JOINT.armL, JOINT.clavL)),
  ].reduce(add)
  // Der Arm ist fast gestreckt.
  const arm = lerp(0.529, 0.5325, lift)
  return {
    spine,
    chest,
    blade,
    lean: Math.atan2(shoulder[2], shoulder[1]),
    long: Math.hypot(shoulder[1], shoulder[2]),
    arm: Math.sqrt(arm ** 2 - (shoulder[0] - WRIST[0]) ** 2),
  }
}

function body(s: number, breath: number): Body {
  const lift = clamp01(s - 1)
  const inhale = breath * lift

  // Der Fuß rollt erst auf die Zehen, dann sinkt die Ferse nach hinten.
  const foot = line([[0, LAID], [1, TIPTOE], [1.25, 66], [1.5, 46], [2, SUNK]], s) + 3 * inhale
  const ankle = s <= 1 ? behindKnee(foot) : overToes(TOE_Z, foot)

  // Die Hüfte sitzt zwischen Händen und Füßen: Die Schultern öffnen sich gleichmäßig, die Knie
  // strecken sich etwas später. Ganz gestreckt sind sie nie.
  const { spine, chest, blade, lean, long, arm: armLong } = trunk(s, breath)
  const reachOut = across(armLong, long, lerp(between(armLong, long, REACH_FROM), OPEN, lift) - 1.5 * inhale)
  const legLength = lerp(LEG_FROM, 0.825, ease(0.1, 1, lift)) - 0.003 * inhale
  const hips = s <= 1 ? START : meet(ankle, legLength, HANDS, reachOut)

  // Das Becken neigt sich so weit, dass die Arme genau bis zu den Händen reichen.
  const shoulders = sub(meet(hips, long, HANDS, armLong), hips)
  const pitch = ((Math.atan2(shoulders[2], shoulders[1]) - lean) * 180) / Math.PI

  const leg = (side: Side): Pose['legs'][Side] => ({
    ankle: forSide(side, [APART, ankle[1], ankle[2]]),
    pole: forSide(side, [0.04, -0.35, 1]),
    foot: turn(X, foot),
  })
  const arm = (side: Side): Pose['arms'][Side] => ({
    wrist: forSide(side, WRIST),
    pole: forSide(side, [lerp(0.35, 1, lift), lerp(0, -0.5, lift), lerp(-1, -0.4, lift)]),
    hand: hand(side, forSide(side, [-0.04, 0, 1]), [0, -1, 0]),
  })
  return setBody({
    root: pelvisAt(hips, pitch),
    turn: {
      pelvis: turn(X, pitch),
      spine,
      chest,
      // Der Kopf hängt locker zwischen den Armen.
      neck: turn(X, line([[0, 0], [1, 1], [2, 12]], s)),
      head: turn(X, line([[0, 0], [1, 2], [2, 18]], s)),
      clavL: blade(1),
      clavR: blade(-1),
      hem: turn(X, -line([[0, 0], [1, 0], [1.5, 14], [2, 20]], s)),
    },
    legs: { L: leg('L'), R: leg('R') },
    arms: { L: arm('L'), R: arm('R') },
  })
}

export const dog: Motion = {
  body,
  keys: [0, 0.5, 1, 1.25, 1.5, 1.75, 2],
  end: 2,
  lead: 2600,
  settled: 3800,
  at: holding({ enter: [[900, 0], [2600, 1]], end: 2, push: 3800, parts: [0] }),
  texts: () => [
    'Geh auf Hände und Knie und stell die Zehen auf.',
    'Heb die Knie und schieb das Gesäß nach hinten oben.',
    'Knie weich, Fersen Richtung Boden.\nEs zieht an Waden und Beinen.',
  ],
  glows: (['L', 'R'] as const).flatMap((side) => [
    { from: [`thigh${side}`, forSide(side, [0.125, 0.84, -0.06])], to: [`thigh${side}`, forSide(side, [0.11, 0.54, -0.045])], radius: 0.085, on: ON.shorts + ON.legs },
    { from: [`shin${side}`, forSide(side, [0.1, 0.45, -0.045])], to: [`shin${side}`, forSide(side, [0.094, 0.25, -0.04])], radius: 0.066, on: ON.legs },
  ]) as Motion['glows'],
  view: { around: 101, above: 11, target: [0, 0.45, 0.015], wide: 1.84, high: 1.52 },
  mat: { ...MAT, z: -0.02, long: 0.98 },
  shade: { middle: [0, 0.35, -0.05], half: 1.15 },
}
