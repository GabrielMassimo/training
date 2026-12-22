// Gezeichnete Körper zu den sechs Dehnübungen (src/stretching.ts).
//
// Jede Haltung ist eine Funktion: Sie bekommt den Stand der Bewegung (0 = lockere Haltung,
// 1 = in der Dehnung) und liefert Flächen: Arme, Beine, Rumpf, Kopf, Matte. Die Körperteile
// hängen an einem Skelett mit festen Längen, deshalb bleibt der Körper in jeder Haltung stimmig.
//
// Gerechnet wird in Körpermaßen: Der Boden liegt bei y = 0, nach oben wird y kleiner. Die Figur
// schaut nach rechts. Am Ende rückt `prepare` sie in die Mitte des Zeichenfelds und macht sie
// so groß, wie es geht.
//
// Wo man die Dehnung spürt, leuchtet eine warme Stelle auf (`glow`).

import { at, limb, mix, mixPt, type Pt } from './figures'

/** Farbe einer Fläche, im CSS `.stretch-figure__…` (src/walnut.css). „far" ist die abgewandte Seite. */
export type Tone =
  | 'mat'
  | 'frame'
  | 'skin'
  | 'skin-far'
  | 'shirt'
  | 'sleeve'
  | 'shirt-far'
  | 'shorts'
  | 'shorts-far'
  | 'hair'
  | 'glow'

/** Eine Fläche als Umriss */
interface Area {
  tone: Tone
  outline: Pt[]
  /** Gerade Kanten statt weicher (Türrahmen) */
  sharp?: boolean
  opacity?: number
}

export interface Shape {
  tone: Tone
  d: string
  opacity: number
}

export interface StretchFigure {
  /** true = unten angeschnitten, die Beine laufen aus dem Bild */
  cropped: boolean
  /**
   * flow = wechselt die ganze Zeit ruhig hin und her (Katze-Kuh).
   * hold = geht einmal in die Dehnung und hält sie.
   */
  kind: 'flow' | 'hold'
  /**
   * Von der Seite sieht man einem Körper, der nach rechts schaut, auf seine rechte Seite.
   * true = So gezeichnet zeigt die Figur die zweite Seite der Übung, also rechts.
   */
  secondSide: boolean
  /** breath: 0 = ausgeatmet, 1 = eingeatmet */
  shapes: (t: number, breath: number) => Shape[]
}

/** Zeichenfeld */
export const FIELD = { width: 320, height: 180 }
const PAD = 5
const MAX_SCALE = 1.62

// Längen des Körpers
const TORSO = 56
const NECK = 20.5
const UPPER = 31
const FORE = 27
const HAND = 10
const THIGH = 44
const SHIN = 42
const RAD = Math.PI / 180

const arm = (shoulder: Pt, wrist: Pt, side: 1 | -1) => limb(shoulder, wrist, UPPER, FORE, side)
const leg = (hip: Pt, ankle: Pt, side: 1 | -1) => limb(hip, ankle, THIGH, SHIN, side)

/** Wert an der Stelle s (0 bis 1) einer Reihe gleichmäßig verteilter Werte, weich verbunden */
function along(values: number[], s: number): number {
  const x = Math.min(0.9999, Math.max(0, s)) * (values.length - 1)
  const i = Math.floor(x)
  const f = x - i
  const v = (k: number) => values[Math.min(values.length - 1, Math.max(0, k))]
  const [a, b, c, d] = [v(i - 1), v(i), v(i + 1), v(i + 2)]
  // Weicher Übergang ohne Wellen (Catmull-Rom)
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
}

/** Richtung von a nach b in Grad */
const angle = (a: Pt, b: Pt) => Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD

/**
 * Schlauch um eine Mittellinie, überall so dick wie angegeben (halbe Dicke, vom Anfang zum Ende).
 * end: Rundung am Ende, 1 = halbrund, kleiner = flacher (Saum von Ärmel und Hose).
 */
function tube(line: Pt[], radii: number[], end = 1): Pt[] {
  const n = line.length
  const left: Pt[] = []
  const right: Pt[] = []
  const dirs = line.map((_, i) => angle(line[Math.max(0, i - 1)], line[Math.min(n - 1, i + 1)]))
  line.forEach((p, i) => {
    const r = along(radii, i / (n - 1))
    left.push(at(p, dirs[i] - 90, r))
    right.push(at(p, dirs[i] + 90, r))
  })
  const cap = (p: Pt, dir: number, r: number, depth: number): Pt[] =>
    [-60, -30, 0, 30, 60].map((a) => {
      const side = at(p, dir + 90, r * Math.sin(a * RAD))
      return at(side, dir, r * depth * Math.cos(a * RAD))
    })
  return [
    ...left,
    ...cap(line[n - 1], dirs[n - 1], radii[radii.length - 1], end),
    ...right.reverse(),
    ...cap(line[0], dirs[0] + 180, radii[0], 1),
  ]
}

/** Stück einer geraden Strecke, von und bis als Anteil ihrer Länge */
const part = (a: Pt, b: Pt, from = 0, to = 1, steps = 6): Pt[] =>
  Array.from({ length: steps + 1 }, (_, i) => mixPt(a, b, mix(from, to, i / steps)))

/** Wirbelsäule: Bogen von der Hüfte zum Nacken. bulge > 0 wölbt den Rücken nach außen. */
function spine(hip: Pt, neck: Pt, bulge: number, from = 0, to = 1): Pt[] {
  const dir = angle(hip, neck)
  return Array.from({ length: 11 }, (_, i) => {
    const s = mix(from, to, i / 10)
    return at(mixPt(hip, neck, s), dir - 90, 4 * s * (1 - s) * bulge)
  })
}

/** Stellt Punkte, die für einen aufrechten Kopf gelten, an ihren Platz und dreht sie. */
const turned = (points: Pt[], to: Pt, deg: number): Pt[] =>
  points.map(([x, y]) => at(at(to, deg, x), deg + 90, y))

const PROFILE: Pt[] = [
  [0, -13],
  [6, -11.6],
  [9.4, -6.6],
  [9.8, -2],
  [12, 1.9],
  [9.8, 3.6],
  [9.6, 7],
  [7.4, 11],
  [2.6, 11.8],
  [-2, 8.6],
  [-7, 5],
  [-10.4, -2],
  [-8, -9.6],
]
const HAIR: Pt[] = [
  [9.6, -8.4],
  [6.4, -13.2],
  [0, -15.4],
  [-7.4, -13.2],
  [-12, -7],
  [-12.4, 0],
  [-9.4, 6],
  [-6.2, 6.4],
  [-5.2, 2],
  [-3.4, -2.6],
  [0.4, -5.2],
  [5, -6.4],
]
const EAR: Pt[] = [
  [-3.4, -2.2],
  [-1, -1.4],
  [-1.4, 1.8],
  [-3.4, 2.6],
  [-4.8, 0],
]

interface Limbs {
  /** Schulter, Ellenbogen, Handgelenk */
  arm: Pt[]
  /** Richtung der Hand in Grad */
  hand: number
  /** Hüfte, Knie, Knöchel */
  leg: Pt[]
  /** Richtung des Fußes in Grad und seine Länge */
  foot: number
  footLength?: number
}

function drawArm({ arm: [shoulder, elbow, wrist], hand }: Limbs, far: boolean): Area[] {
  const skin: Tone = far ? 'skin-far' : 'skin'
  return [
    { tone: skin, outline: tube(part(shoulder, elbow), [6.4, 6.4, 5.4]) },
    { tone: skin, outline: tube(part(elbow, wrist), [5.4, 5.6, 4.6, 3.7]) },
    { tone: skin, outline: tube(part(wrist, at(wrist, hand, HAND), 0, 0.72, 4), [3.7, 4.4, 3]) },
    { tone: far ? 'shirt-far' : 'sleeve', outline: tube(part(shoulder, elbow, 0, 0.56), [8.6, 8.3, 7.6], 0.25) },
  ]
}

function drawLeg({ leg: [hip, knee, ankle], foot, footLength = 19 }: Limbs, far: boolean): Area[] {
  const skin: Tone = far ? 'skin-far' : 'skin'
  return [
    { tone: skin, outline: tube(part(hip, knee, 0.4, 1), [10.4, 9.6, 8.2]) },
    { tone: skin, outline: tube(part(knee, ankle), [7.8, 8.6, 7, 4.8]) },
    { tone: skin, outline: tube(part(ankle, at(ankle, foot, footLength), 0, 0.82, 5), [5, 5.2, 4.2, 2.9]) },
    { tone: far ? 'shorts-far' : 'shorts', outline: tube(part(hip, knee, 0, 0.72), [13.4, 13, 11.4], 0.2) },
  ]
}

/** Warme Stelle: Flächen übereinander, jede kleiner als die davor. So läuft der Rand weich aus. */
const GLOW_LAYERS = 9

function glow(line: Pt[], radius: number, strength: number): Area[] {
  return Array.from({ length: GLOW_LAYERS }, (_, i) => {
    const r = radius * 1.1 * (1 - i / (GLOW_LAYERS + 0.5))
    return {
      tone: 'glow' as const,
      outline: tube(line, [r * 0.8, r, r * 0.8]),
      opacity: (0.08 + 0.02 * i) * strength,
    }
  })
}

interface Side {
  hip: Pt
  neck: Pt
  bulge: number
  /** Richtung des Halses und Blickrichtung in Grad */
  neckDeg: number
  face: number
  near: Limbs
  far: Limbs
  mat: [number, number]
  glows?: Area[]
  /** Der Arm liegt neben dem Kopf und verschwindet dahinter (Kindhaltung) */
  armBehindHead?: boolean
  /** Das vordere Bein liegt vor dem Arm (Gesäß im Liegen) */
  armBehindLeg?: boolean
}

/** Setzt einen Körper von der Seite zusammen, von hinten nach vorn. */
function side(body: Side, breath: number): Area[] {
  const { hip, neck, bulge, neckDeg, face, near, far } = body
  const head = at(neck, neckDeg, NECK)
  // Beim Einatmen weitet sich der Brustkorb ein wenig.
  const chest = 13.4 + 1.3 * breath
  const armNear = drawArm(near, false)
  const headParts: Area[] = [
    { tone: 'skin', outline: tube(part(neck, head, -0.1, 0.8, 4), [6.4, 5.8, 5.8]) },
    { tone: 'skin', outline: turned(PROFILE, head, face) },
    { tone: 'hair', outline: turned(HAIR, head, face) },
    { tone: 'skin-far', outline: turned(EAR, head, face) },
  ]
  const legNear = drawLeg(near, false)
  return [
    matOf(body.mat),
    ...drawArm(far, true),
    ...drawLeg(far, true),
    ...(body.armBehindHead ? armNear : []),
    ...headParts,
    { tone: 'shirt', outline: tube(spine(hip, neck, bulge), [12.6, 11.6 + 0.5 * breath, chest, chest, 8]) },
    { tone: 'shorts', outline: tube(spine(hip, neck, bulge, 0, 0.17), [13.4, 13, 12.4], 0.15) },
    ...(body.armBehindLeg ? armNear : []),
    ...legNear,
    ...(body.glows ?? []),
    ...(body.armBehindHead || body.armBehindLeg ? [] : armNear),
  ]
}

const matOf = ([from, to]: [number, number]): Area => ({
  tone: 'mat',
  outline: tube(part([from, 3], [to, 3], 0, 1, 8), [2.8, 2.8, 2.8]),
})

type Raw = (t: number, breath: number) => Area[]

interface Entry {
  kind: StretchFigure['kind']
  secondSide?: boolean
  pose: Raw
}

/** Warm wird die Stelle erst, wenn die Dehnung fast erreicht ist. Mit dem Atem lebt sie etwas. */
const warmth = (t: number, breath: number) =>
  Math.min(1, Math.max(0, (t - 0.35) / 0.5)) * (1 - 0.35 * breath)

const RAW: Record<string, Entry> = {
  // 0 = Kuh: Rücken hängt durch, Blick nach vorn. 1 = Katze: Rücken rund, Kopf hängt.
  'dehnen-katze-kuh': {
    kind: 'flow',
    pose: (t, breath) => {
      const hip: Pt = [mix(-1, 2, t), -51]
      const neck: Pt = [mix(55, 51, t), mix(-61, -64, t)]
      const bulge = mix(-9, 17, t)
      const knee: Pt = [1, -8]
      const back = spine(hip, neck, bulge, 0.18, 0.86)
      const dir = angle(hip, neck)
      return side(
        {
          hip,
          neck,
          bulge,
          neckDeg: mix(-38, 48, t),
          face: mix(8, 128, t),
          near: { arm: arm([neck[0] - 3, neck[1] + 2], [54, -5], 1), hand: 4, leg: [hip, knee, [-40, -6]], foot: 176 },
          far: {
            arm: arm([neck[0], neck[1] + 2], [62, -5], 1),
            hand: 4,
            leg: [hip, [9, -8], [-32, -6]],
            foot: 176,
          },
          mat: [-66, 86],
          glows: [
            ...glow(back.map((p) => at(p, dir - 90, 5.5)), 6.4, Math.max(0, t * 1.6 - 0.6)),
            ...glow(back.map((p) => at(p, dir + 90, 6.5)), 5.4, Math.max(0, 0.75 - t * 2)),
          ],
        },
        breath,
      )
    },
  },

  // 0 = auf Händen und Knien. 1 = Gesäß auf den Fersen, Arme lang, Stirn am Boden.
  'dehnen-kindhaltung': {
    kind: 'hold',
    pose: (t, breath) => {
      const knee: Pt = [0, -8]
      const hip = at(knee, mix(-92, -157, t), THIGH)
      const neck = mixPt([hip[0] + 55, -63], [hip[0] + 53, -25], t)
      const bulge = mix(2, 11, t)
      const wrist = mixPt([56, -5], [66, -5], t)
      const dir = angle(hip, neck)
      return side(
        {
          hip,
          neck,
          bulge,
          neckDeg: mix(-6, 29, t),
          face: mix(80, 108, t),
          near: { arm: arm([neck[0] - 2, neck[1] + 2], wrist, -1), hand: 4, leg: [hip, knee, [-41, -6]], foot: 176 },
          far: {
            arm: arm([neck[0], neck[1] + 2], [wrist[0] + 8, -5], -1),
            hand: 4,
            leg: [hip, [6, -8], [-35, -6]],
            foot: 176,
          },
          mat: [-72, 92],
          armBehindHead: true,
          glows: glow(
            spine(hip, neck, bulge, 0.1, 0.72).map((p) => at(p, dir - 90, 4.5)),
            7,
            warmth(t, breath),
          ),
        },
        breath,
      )
    },
  },

  // 0 = aufrecht im Kniestand. 1 = Becken nach vorn und unten geschoben.
  'dehnen-hueftbeuger': {
    kind: 'hold',
    secondSide: true,
    pose: (t, breath) => {
      const knee: Pt = [-20, -8]
      const hip = at(knee, mix(-88, -50, t), THIGH)
      const lean = mix(-88, -93, t)
      const neck = at(hip, lean, TORSO)
      const front = leg(hip, [48, -7], -1)
      return side(
        {
          hip,
          neck,
          bulge: mix(1, -3, t),
          neckDeg: mix(-86, -88, t),
          face: 0,
          near: {
            // Die Hand liegt an der Hüfte, der Ellenbogen zeigt nach hinten: So bleibt die Leiste frei.
            arm: arm([neck[0] - 1, neck[1] + 7], [hip[0] - 1, hip[1] - 15], 1),
            hand: 40,
            leg: [hip, knee, [-62, -6]],
            foot: 176,
          },
          far: {
            arm: arm([neck[0] + 2, neck[1] + 7], [front[1][0] - 9, front[1][1] - 9], 1),
            hand: 20,
            leg: front,
            foot: 3,
          },
          mat: [-92, 78],
          glows: glow(
            [at(hip, -62, 15), at(hip, -20, 7.5), at(mixPt(hip, knee, 0.3), -40, 6.5), at(mixPt(hip, knee, 0.58), -40, 5)],
            6.6,
            warmth(t, breath),
          ),
        },
        breath,
      )
    },
  },

  // 0 = aufrecht im Sitzen, Hände auf den Knien. 1 = nach vorn geneigt, Hände an den Knöcheln.
  'dehnen-vorbeuge': {
    kind: 'hold',
    pose: (t, breath) => {
      const hip: Pt = [0, -13]
      const knee = at(hip, -14, THIGH)
      const ankle = at(knee, 19, SHIN)
      const lean = mix(-90, -45, t)
      const neck = at(hip, lean, TORSO)
      const wrist = mixPt([46, -35], [82, -23], t)
      return side(
        {
          hip,
          neck,
          bulge: mix(1, 5, t),
          neckDeg: mix(-86, -34, t),
          face: mix(0, 46, t),
          near: { arm: arm([neck[0], neck[1] + 5], wrist, 1), hand: mix(20, 35, t), leg: [hip, knee, ankle], foot: -78 },
          far: {
            arm: arm([neck[0] + 2, neck[1] + 5], [wrist[0] + 5, wrist[1] - 2], 1),
            hand: mix(20, 35, t),
            leg: [hip, [knee[0] + 3, knee[1] - 3], [ankle[0] + 5, ankle[1]]],
            foot: -74,
          },
          mat: [-26, 106],
          glows: glow(
            [0.12, 0.35, 0.58, 0.8].map((s) => at(mixPt(hip, knee, s), 78, 5)),
            6,
            warmth(t, breath),
          ),
        },
        breath,
      )
    },
  },

  // Auf dem Rücken, ein Knöchel liegt auf dem anderen Knie. 1 = beide Beine zur Brust gezogen.
  'dehnen-gesaess': {
    kind: 'hold',
    secondSide: true,
    pose: (t, breath) => {
      const hip: Pt = [0, -14]
      const neck: Pt = [-55, -12]
      // Das abgewandte Bein trägt. Das vordere liegt quer darüber, sein Knie zeigt zu uns
      // und erscheint deshalb verkürzt.
      const lift = mix(-52, -122, t)
      const holdKnee = at(hip, lift, THIGH)
      const holdAnkle = at(holdKnee, mix(72, -26, t), SHIN)
      const rest = at(at(hip, lift, THIGH * 0.8), lift - 90, 9)
      const crossKnee = mixPt([38, -28], [21, -45], t)
      const grip = at(at(hip, lift, THIGH * 0.5), lift + 90, 11)
      return side(
        {
          hip,
          neck,
          bulge: 0,
          neckDeg: 178,
          face: -92,
          near: {
            arm: arm([neck[0] + 5, neck[1] - 1], grip, -1),
            hand: lift + 60,
            leg: [hip, crossKnee, rest],
            foot: lift - 70,
            footLength: 15,
          },
          far: {
            arm: arm([neck[0] + 6, neck[1] - 2], [grip[0] + 2, grip[1] - 4], -1),
            hand: lift + 60,
            leg: [hip, holdKnee, holdAnkle],
            foot: mix(3, -78, t),
          },
          mat: [-94, 62],
          armBehindLeg: true,
          glows: glow(
            [at(hip, 110, 2), at(mixPt(hip, crossKnee, 0.2), 45, 3.5), at(mixPt(hip, crossKnee, 0.42), 45, 4)],
            8,
            warmth(t, breath),
          ),
        },
        breath,
      )
    },
  },

  // Von vorn, ab der Hüfte. 1 = einen Schritt vor und vom Arm weggedreht, die Brust öffnet sich.
  'dehnen-brust': {
    kind: 'hold',
    pose: (t, breath) => {
      const x = mix(3, -10, t)
      const lean = mix(0, -3, t)
      const hip: Pt = [mix(3, -5, t), 0]
      const top = -TORSO - 1
      // Beim Wegdrehen rückt die freie Schulter nach hinten, der Rumpf erscheint schmaler.
      const free: Pt = [x - mix(18, 15, t), top + 9]
      const held: Pt = [x + mix(17, 16, t), top + 8 + lean * 0.3]
      const neck: Pt = [x, top]
      const head: Pt = [x + mix(0, -3, t), top - 21]
      const elbow: Pt = [mix(36, 38, t), top + 6]
      const wrist: Pt = [elbow[0] + 1, elbow[1] - FORE]
      const chest = 1 + 0.03 * breath
      const waist = hip[0]
      const torso: Pt[] = [
        [x - 6, top - 1],
        [free[0] + 2, free[1] - 7],
        [free[0] - 5 * chest, free[1] + 2],
        [free[0] - 1 * chest, free[1] + 14],
        [mix(free[0], hip[0] - 14, 0.7), top + 34],
        [hip[0] - 15, -2],
        [hip[0] + 15, -2],
        [mix(held[0], hip[0] + 14, 0.7), top + 34],
        [held[0] + 0.5 * chest, held[1] + 14],
        [held[0] + 4, held[1] + 2],
        [held[0] - 2, held[1] - 7],
        [x + 6, top - 1],
      ]
      const freeElbow: Pt = [free[0] - 7, free[1] + 29]
      const freeWrist: Pt = [freeElbow[0] + 4, freeElbow[1] + 26]
      const thigh = (s: 1 | -1): Area[] => [
        { tone: 'skin', outline: tube(part([hip[0] + s * 7.5, 0], [hip[0] + s * 10, 46], 0.4, 1), [9.6, 8.4]) },
        { tone: 'shorts', outline: tube(part([hip[0] + s * 7, -2], [hip[0] + s * 9.6, 40], 0, 0.76), [9.4, 11.2, 11], 0.15) },
      ]
      const turn = mix(0, -2.6, t)
      return [
        { tone: 'frame', sharp: true, outline: [[44, -130], [56, -130], [56, 60], [44, 60]] },
        { tone: 'frame', sharp: true, outline: [[-72, -130], [-60, -130], [-60, 60], [-72, 60]] },
        ...thigh(-1),
        ...thigh(1),
        { tone: 'skin', outline: tube(part(free, freeElbow), [6.4, 6.4, 5.4]) },
        { tone: 'skin', outline: tube(part(freeElbow, freeWrist), [5.4, 5.6, 4.6, 3.7]) },
        { tone: 'skin', outline: tube(part(freeWrist, at(freeWrist, 88, HAND), 0, 0.8, 4), [3.7, 4.6, 3.2]) },
        { tone: 'sleeve', outline: tube(part(free, freeElbow, 0, 0.56), [8.4, 8.3, 7.6], 0.25) },
        { tone: 'skin', outline: tube(part(neck, head, -0.25, 0.7, 4), [7.4, 6.2, 6]) },
        { tone: 'shirt', outline: torso },
        {
          tone: 'shorts',
          outline: [
            [waist - 14.2, -13],
            [waist, -11.6],
            [waist + 14.2, -13],
            [waist + 16.4, -2],
            [waist + 17.4, 10],
            [waist, 11],
            [waist - 17.4, 10],
            [waist - 16.4, -2],
          ],
        },
        { tone: 'skin', outline: tube(part(held, elbow), [6.4, 6.4, 5.6]) },
        { tone: 'skin', outline: tube(part(elbow, wrist), [5.6, 5.6, 4.6, 3.7]) },
        { tone: 'skin', outline: tube(part(wrist, at(wrist, -90, HAND), 0, 0.8, 4), [3.7, 4.6, 3.2]) },
        { tone: 'sleeve', outline: tube(part(held, elbow, 0, 0.6), [8, 8.2, 7.6], 0.25) },
        ...glow(
          [[x + 3, top + 21], [mix(x, held[0], 0.6), top + 18], [held[0] + 1, held[1] + 4], [held[0] + 9, held[1] + 1]],
          8.4,
          warmth(t, breath),
        ),
        {
          tone: 'skin',
          outline: [[0, -13], [7, -10.6], [9.8, -3], [8.6, 5], [4.6, 11], [0, 12.6], [-4.6, 11], [-8.6, 5], [-9.8, -3], [-7, -10.6]].map(
            ([a, b]): Pt => [head[0] + a, head[1] + b],
          ),
        },
        {
          tone: 'hair',
          outline: [
            [0, -15.6],
            [8, -13],
            [11.2, -5.6],
            [10.4 , 1],
            [8.6 + turn * 0.2, -4],
            [5 + turn, -7.4],
            [turn, -8],
            [-5 + turn, -7.4],
            [-8.6 + turn * 0.2, -4],
            [-10.4, 1],
            [-11.2, -5.6],
            [-8, -13],
          ].map(([a, b]): Pt => [head[0] + a, head[1] + b]),
        },
      ]
    },
  },
}

const round = (n: number) => Math.round(n * 100) / 100

/** Weiche geschlossene Linie durch alle Punkte */
function smoothPath(points: Pt[]): string {
  const n = points.length
  const p = (i: number) => points[(i + n) % n]
  let d = `M${round(points[0][0])} ${round(points[0][1])}`
  for (let i = 0; i < n; i++) {
    const [a, b, c, e] = [p(i - 1), p(i), p(i + 1), p(i + 2)]
    d +=
      `C${round(b[0] + (c[0] - a[0]) / 6)} ${round(b[1] + (c[1] - a[1]) / 6)} ` +
      `${round(c[0] - (e[0] - b[0]) / 6)} ${round(c[1] - (e[1] - b[1]) / 6)} ${round(c[0])} ${round(c[1])}`
  }
  return `${d}Z`
}

const sharpPath = (points: Pt[]) => `M${points.map((p) => `${round(p[0])} ${round(p[1])}`).join('L')}Z`

/** Rückt die Figur in die Mitte des Feldes, so groß wie möglich, und macht aus den Umrissen Pfade. */
function prepare({ kind, secondSide = false, pose }: Entry): StretchFigure {
  let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    for (const { outline, tone } of pose(t, 1)) {
      // Der Türrahmen läuft oben und unten aus dem Bild, er bestimmt nur die Breite.
      for (const [x, y] of outline) {
        minX = Math.min(minX, x)
        maxX = Math.max(maxX, x)
        if (tone === 'frame') continue
        minY = Math.min(minY, y)
        maxY = Math.max(maxY, y)
      }
    }
  }
  // Die Figur am Türrahmen ist unten angeschnitten: Sie reicht über das Feld hinaus.
  const cropped = maxY > 20
  if (cropped) maxY = 14
  const scale = Math.min(
    MAX_SCALE,
    (FIELD.width - 2 * PAD) / (maxX - minX),
    (FIELD.height - 2 * PAD) / (maxY - minY),
  )
  const midX = (minX + maxX) / 2
  // Alle Figuren stehen auf derselben Höhe, damit der Boden beim Wechsel nicht springt.
  const place = ([x, y]: Pt): Pt => [
    FIELD.width / 2 + (x - midX) * scale,
    FIELD.height - PAD + (y - maxY) * scale,
  ]
  return {
    kind,
    secondSide,
    cropped,
    shapes: (t, breath) =>
      pose(t, breath).map(({ tone, outline, sharp, opacity = 1 }) => ({
        tone,
        d: (sharp ? sharpPath : smoothPath)(outline.map(place)),
        opacity: round(opacity),
      })),
  }
}

const prepared = new Map<string, StretchFigure>()

/** Die Figur zu einer Dehnübung. null = Es gibt keine. */
export function stretchFigureFor(id: string): StretchFigure | null {
  const raw = RAW[id]
  if (!raw) return null
  let figure = prepared.get(id)
  if (!figure) {
    figure = prepare(raw)
    prepared.set(id, figure)
  }
  return figure
}
