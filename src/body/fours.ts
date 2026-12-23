// Die beiden Übungen, die auf Händen und Knien beginnen: „Katze-Kuh" und „Kindhaltung".

import { add, clamp01, ease, lerp, mul, qMul, turn, type Vec } from './math.ts'
import { forSide, hand, holding, kneeling, line, MAT, ON, pelvisAt, pitchFor, wave, X, Y, Z, type Motion, type Side } from './motion.ts'
import { setBody, type Body, type Pose } from './rig.ts'

interface Fours {
  /** So weit sind die Oberschenkel nach hinten gekippt, in Grad */
  back: number
  /** Abstand der Knie von der Mitte */
  knee: number
  /** Höhe der Schultergelenke über dem Boden */
  shoulders: number
  /** Beugung von Lende, Brustkorb, Hals und Kopf, in Grad: + = rund, − = durchgestreckt */
  spine: number
  chest: number
  neck: number
  head: number
  /** Wo die Handgelenke sind: Abstand von der Mitte und nach vorn */
  wrist: [number, number]
  /** + = Schulterblätter auseinander, − = zusammen, in Grad */
  spread: number
  /** So weit sind die Schultern Richtung Ohren gezogen, in Grad */
  lift: number
  /** So weit rutscht das Hemd vorn hoch, in Grad */
  hem?: number
  /** Wohin die Ellenbogen zeigen (links) */
  elbow: Vec
}

function fours(f: Fours): Body {
  const L = kneeling('L', f.back, f.knee, 0.085)
  const R = kneeling('R', f.back, f.knee, 0.085)
  const hips = mul(add(L.hip, R.hip), 0.5)
  // Das Becken neigt sich so weit, dass die Schultern auf der richtigen Höhe über den Händen sind.
  const pitch = pitchFor(f.shoulders - hips[1], f.spine, f.chest)
  const arm = (side: Side): Pose['arms'][Side] => ({
    wrist: forSide(side, [f.wrist[0], 0.021, f.wrist[1]]),
    pole: forSide(side, f.elbow),
    hand: hand(side, forSide(side, [-0.04, 0, 1]), [0, -1, 0]),
  })
  const blade = (sign: number) => qMul(turn(Y, -sign * f.spread), turn(Z, sign * f.lift))
  return setBody({
    root: pelvisAt(hips, pitch),
    turn: {
      pelvis: turn(X, pitch),
      spine: turn(X, f.spine),
      chest: turn(X, f.chest),
      neck: turn(X, f.neck),
      head: turn(X, f.head),
      clavL: blade(1),
      clavR: blade(-1),
      hem: turn(X, -(f.hem ?? 0)),
    },
    legs: { L: L.leg, R: R.leg },
    arms: { L: arm('L'), R: arm('R') },
  })
}

/** 0 = Kuh: der Rücken hängt durch, der Blick geht nach vorn. 1 = Katze: der Rücken ist rund, der Kopf hängt. */
const catCowBody = (s: number, breath: number): Body =>
  fours({
    back: line([[0, -2], [0.4, 0], [1, 3]], s),
    knee: 0.1,
    shoulders: line([[0, 0.535], [0.4, 0.552], [1, 0.572]], s),
    spine: line([[0, -14], [0.4, -3], [1, 34]], s),
    chest: line([[0, -19], [0.4, -3], [1, 38]], s) - breath,
    neck: line([[0, -20], [0.4, -2], [1, 22]], s),
    head: line([[0, -24], [0.4, -4], [1, 20]], s),
    wrist: [0.17, 0.47],
    spread: line([[0, -8], [0.4, 0], [1, 14]], s),
    lift: line([[0, -3], [0.4, 0], [1, 2]], s),
    elbow: [0.35, 0, -1],
  })

/** Eine Bewegung, einatmen oder ausatmen */
const HALF_MS = 4200
/** So viel davon bewegt sich der Rücken, danach bleibt er kurz so. */
const MOVE_MS = 3500
const NEUTRAL = 0.4

export const catCow: Motion = {
  body: catCowBody,
  keys: [0, 0.2, 0.4, 0.6, 0.8, 1],
  end: 1,
  lead: 1500,
  settled: MOVE_MS,
  // Beide Haltungen einmal
  previewed: HALF_MS + MOVE_MS + 600,
  still: [NEUTRAL, 0, 1],
  at: (prep, hold, prepAll) => {
    if (hold <= 0) {
      const calm = ease(prepAll, prepAll - 1500, prep) * ease(500, 1500, prep)
      return { way: NEUTRAL, breath: wave(prep) * calm, glow: [0, 0], part: 0 }
    }
    const t = hold % (2 * HALF_MS)
    const out = t >= HALF_MS
    const from = hold < HALF_MS ? NEUTRAL : out ? 0 : 1
    const way = lerp(out ? 0 : from, out ? 1 : 0, ease(0, MOVE_MS, out ? t - HALF_MS : t))
    return {
      way,
      breath: clamp01(1 - way / NEUTRAL) * 0.8,
      glow: [clamp01((way - 0.45) / 0.5), clamp01((0.32 - way) / 0.3) * 0.85],
      part: out ? 2 : 1,
    }
  },
  texts: () => [
    'Geh auf Hände und Knie: Hände unter den Schultern, Knie unter der Hüfte.',
    'Einatmen: Lass den Rücken durchhängen, der Blick geht nach vorn.',
    'Ausatmen: Mach den Rücken rund und lass den Kopf hängen.',
  ],
  glows: [
    { from: ['pelvis', [0, 1.02, -0.14]], to: ['spine', [0, 1.15, -0.125]], radius: 0.15, on: ON.shirt, group: 0 },
    { from: ['spine', [0, 1.15, -0.125]], to: ['chest', [0, 1.36, -0.13]], radius: 0.15, on: ON.shirt, group: 0 },
    { from: ['pelvis', [0, 0.98, 0.14]], to: ['spine', [0, 1.19, 0.12]], radius: 0.17, on: ON.shirt, group: 1 },
  ],
  view: { around: 66, above: 10, target: [0, 0.33, 0.13], wide: 1.72, high: 1.1 },
  mat: { ...MAT, z: 0.1 },
  shade: { middle: [0, 0.3, 0.1], half: 1.05 },
}

/** 0 = auf Händen und Knien, 1 = Gesäß bei den Fersen, 2 = Arme lang, Stirn Richtung Boden */
const childBody = (s: number, breath: number): Body =>
  fours({
    back: line([[0, 0], [0.5, 34], [1, 60], [2, 63]], s) - 1.2 * breath * clamp01(s - 1),
    knee: line([[0, 0.1], [1, 0.15], [2, 0.155]], s),
    shoulders: line([[0, 0.552], [0.5, 0.43], [1, 0.3], [2, 0.205]], s) + 0.006 * breath,
    spine: line([[0, -3], [1, 14], [2, 15]], s),
    chest: line([[0, -3], [1, 8], [2, 4]], s),
    neck: line([[0, -2], [1, 0], [2, 4]], s),
    head: line([[0, -4], [1, 2], [2, 6]], s),
    wrist: [line([[0, 0.17], [2, 0.18]], s), line([[0, 0.47], [1, 0.48], [2, 0.635]], s)],
    spread: line([[0, 0], [1, 6], [2, 4]], s),
    lift: line([[0, 0], [1, 12], [2, 20]], s),
    hem: line([[0, 0], [1, 34], [2, 36]], s),
    elbow: [lerp(0.35, 1, clamp01(s)), lerp(0, -0.2, clamp01(s)), lerp(-1, -0.3, clamp01(s))],
  })

export const child: Motion = {
  body: childBody,
  keys: [0, 0.3, 0.6, 1, 1.5, 2],
  end: 2,
  lead: 4000,
  settled: 3000,
  at: holding({ enter: [[500, 0], [4000, 1]], end: 2, push: 3000, parts: [0] }),
  texts: () => [
    'Schieb das Gesäß nach hinten zu den Fersen.',
    'Streck die Arme lang nach vorn, die Stirn geht Richtung Boden.',
    'Bleib so und atme ruhig in den Rücken.',
  ],
  glows: [
    { from: ['pelvis', [0, 0.99, -0.14]], to: ['spine', [0, 1.15, -0.125]], radius: 0.135, on: ON.shirt },
    { from: ['spine', [0, 1.15, -0.125]], to: ['chest', [0, 1.34, -0.13]], radius: 0.135, on: ON.shirt },
  ],
  view: { around: 62, above: 14, target: [0, 0.24, 0.08], wide: 1.62, high: 1.05 },
  mat: { ...MAT, z: 0.1 },
  shade: { middle: [0, 0.3, 0.1], half: 1.05 },
}
