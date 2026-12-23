// „Gesäß im Liegen", gezeichnet für die erste Seite: linker Knöchel auf dem rechten Knie.
//
// Der Weg `s`: 0 = auf dem Rücken, Füße aufgestellt, 1 = der linke Knöchel liegt auf dem rechten
// Oberschenkel, 2 = die Hände halten den Oberschenkel, 3 = beide Beine zur Brust gezogen.

import { add, clamp01, dot, ease, lerpV, mul, qMul, qRot, slerp, sub, turn, unit, type Vec } from './math.ts'
import { forSide, hand, holding, line, MAT, ON, track, X, Y, type Motion, type Side } from './motion.ts'
import { JOINT, setBody, SHIN, THIGH, type Body, type Pose } from './rig.ts'

/** Höhe des Beckens, wenn der Rücken am Boden liegt */
const LOW = 0.128

function body(s: number, breath: number): Body {
  const lift = clamp01(s - 1)
  const pull = clamp01(s - 2)
  // Zieht man die Beine heran, rollt das Becken ein klein wenig mit.
  const pitch = -90 - line([[0, 0], [2, 1], [3, 6]], s)
  const pelvis = turn(X, pitch)
  const root: Vec = [0, LOW + 0.012 * pull, 0]
  const hip = (side: Side): Vec => add(root, qRot(pelvis, sub(JOINT[`thigh${side}`], JOINT.pelvis)))

  // Das rechte Bein: erst steht der Fuß am Boden, dann kommt das Knie über den Bauch.
  // Winkel des Oberschenkels: 0 = flach am Boden Richtung Füße, 90 = senkrecht
  const hipR = hip('R')
  const deg = line([[0, 58], [1, 60], [1.5, 80], [2, 95], [3, 114]], s) - 1.6 * breath * pull
  const a = (deg * Math.PI) / 180
  const kneeR = add(hipR, [0, THIGH * Math.sin(a), THIGH * Math.cos(a)])
  const standing: Vec = [-0.1, 0.086, hipR[2] + 0.395]
  // So hängt der Unterschenkel, wenn der Fuß in der Luft ist
  const b = (line([[1, -62], [1.5, -34], [2, -12], [3, 4]], s) * Math.PI) / 180
  const hanging = add(kneeR, [0, SHIN * Math.sin(b), SHIN * Math.cos(b)])
  const ankleR = lerpV(standing, hanging, ease(1, 1.35, s))

  const pose: Pose = {
    root,
    turn: {
      pelvis,
      spine: turn(X, line([[0, 0], [2, 1], [3, 5]], s)),
      chest: turn(X, line([[0, 0], [2, 0], [3, 1]], s) - 0.8 * breath),
      hem: turn(X, -line([[0, 0], [1, 12], [2, 34], [3, 40]], s)),
      // Der Hinterkopf liegt auf der Matte.
      neck: turn(X, -10),
      head: turn(X, 11),
      clavL: turn(Y, -9 * ease(1, 2, s)),
      clavR: turn(Y, 9 * ease(1, 2, s)),
    },
    legs: {
      L: { ankle: [0.1, 0.086, hipR[2] + 0.395], pole: [0.1, 1, 0.2], foot: turn(X, 0) },
      R: { ankle: ankleR, pole: [-0.05, 1, lerpNumber(0.5, -0.6, lift)], foot: turn(X, 0) },
    },
    arms: { L: { wrist: [0, 0, 0], pole: X, hand: turn(X, 0) }, R: { wrist: [0, 0, 0], pole: X, hand: turn(X, 0) } },
  }
  let bare = setBody(pose)
  // In der Luft steht der Fuß rechtwinklig zum Unterschenkel.
  const flat = turn(X, 0)
  pose.legs.R.foot = slerp(flat, qMul(bare.shinR.q, turn(X, 12)), ease(1, 1.4, s))

  // Das linke Bein: Der Knöchel hebt ab und legt sich quer auf den rechten Oberschenkel, kurz vor das Knie.
  const t = bare.thighR
  const rest = add(t.p, qRot(t.q, [-0.045, -0.345, 0.104]))
  const go = ease(0.05, 0.95, s)
  const start: Vec = [0.1, 0.086, hipR[2] + 0.395]
  const mid = add(lerpV(start, rest, 0.55), [0.16, 0.14, 0.06])
  pose.legs.L.ankle = track([[0, start], [0.5, mid], [1, rest]], go)
  const outward = add(qRot(t.q, [0.25, -0.35, 0.0]), [1, 0.15, 0])
  // Die Richtung des Knies steht immer quer zum Bein. Fiele sie mit dem Oberschenkel zusammen, drehte sich das Bein um.
  const along = unit(sub(pose.legs.L.ankle, hip('L')))
  const knee = lerpV([0.1, 1, 0.2], unit(outward), ease(0.1, 0.8, s))
  pose.legs.L.pole = sub(knee, mul(along, dot(knee, along)))
  bare = setBody(pose)
  pose.legs.L.foot = slerp(flat, qMul(bare.shinL.q, turn(X, 14)), ease(0.02, 0.3, s))

  // Die Arme liegen neben dem Körper, dann fassen beide Hände hinter den rechten Oberschenkel:
  // die linke zwischen den Beinen hindurch, die rechte außen herum.
  bare = setBody(pose)
  const thigh = bare.thighR
  for (const side of ['L', 'R'] as const) {
    const inner = side === 'L' ? 1 : -1
    const lying = forSide(side, [0.33, 0.028, -0.05])
    const grip = add(thigh.p, qRot(thigh.q, [inner * 0.094, side === 'L' ? -0.17 : -0.248, -0.082]))
    const reach = ease(1, 1.95, s)
    // Die linke Hand geht erst über den Bauch und dann zwischen den Beinen hindurch, nie durch das Bein.
    const over: Vec = side === 'L' ? [0.21, 0.3, -0.24] : [-0.29, 0.26, -0.12]
    const close: Vec = add(grip, side === 'L' ? [0.03, 0.03, -0.13] : [-0.07, 0.02, -0.04])
    pose.arms[side] = {
      wrist: track([[0, lying], [0.4, over], [0.75, close], [1, grip]], reach),
      pole: lerpV(forSide(side, [0.7, 0.2, -0.6]), forSide(side, [0.9, -0.35, 0.1]), reach),
      hand: slerp(
        hand(side, forSide(side, [0.05, 0, 1]), [0, -1, 0]),
        hand(side, qRot(thigh.q, [-inner * 0.68, -0.05, -0.73]), qRot(thigh.q, [-inner * 0.73, 0, 0.68])),
        ease(0.1, 0.9, reach),
      ),
      curl: [4 + 30 * ease(0.55, 1, reach), 4 + 30 * ease(0.55, 1, reach)],
    }
  }
  return setBody(pose)
}
const lerpNumber = (a: number, b: number, t: number) => a + (b - a) * t

export const glute: Motion = {
  body,
  keys: [0, 0.25, 0.5, 0.75, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.5, 3],
  end: 3,
  lead: 4500,
  settled: 3000,
  at: holding({ enter: [[300, 0], [2300, 1], [4500, 2]], end: 3, push: 3000, parts: [0, 2300] }),
  texts: (second) => {
    const [up, down] = second ? ['rechten', 'linke'] : ['linken', 'rechte']
    return [
      `Leg dich auf den Rücken und den ${up} Knöchel aufs ${down} Knie.`,
      `Fass mit beiden Händen hinter den ${down}n Oberschenkel.`,
      'Zieh beide Beine zur Brust, der Kopf bleibt am Boden.',
      `Halte die Position und atme ruhig.\nEs zieht ${second ? 'rechts' : 'links'} am Gesäß.`,
    ]
  },
  glows: [
    { from: ['pelvis', [0.09, 0.95, -0.13]], to: ['thighL', [0.115, 0.87, -0.09]], radius: 0.1, on: ON.shorts + ON.shirt },
    { from: ['thighL', [0.115, 0.87, -0.09]], to: ['thighL', [0.135, 0.79, -0.075]], radius: 0.09, on: ON.shorts },
  ],
  view: { around: 52, above: 17, target: [0, 0.3, -0.1], wide: 1.6, high: 1.06 },
  mat: { ...MAT, z: -0.12 },
  shade: { middle: [0, 0.3, -0.1], half: 1.15 },
}
