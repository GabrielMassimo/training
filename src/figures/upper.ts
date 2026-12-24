// Die Übungen für den Oberkörper: Brust, Rücken, Schultern, Arme, Rumpf.
// Wie eine Übung aufgebaut ist, steht in src/figures.ts.

import { BACK, FORE, SEAT, STAND, TORSO, UPPER, onTrunk, person, type Pose } from './body'
import {
  barbell,
  bench,
  block,
  cable,
  drum,
  dumbbell,
  foot,
  ground,
  pad,
  pipe,
  rod,
  roller,
  seat,
  tower,
} from './gear'
import { LAYER, type Scene } from './scene'
import type { Exercise } from './exercise'
import { FORWARD, RIGHT, UP, at, cos, from, length, mirror, mix, mix3, sin, sub, toward, type V3 } from './space'

/** Beide Seiten nacheinander: erst rechts, dann links */
const sides = (draw: (side: 1 | -1) => void) => {
  draw(1)
  draw(-1)
}

/** So weit ist das Seil aus der Rolle gezogen, wenn sein Ende von start nach now gewandert ist. */
const pulled = (roll: V3, start: V3, now: V3) => length(sub(now, roll)) - length(sub(start, roll))

/** Stand mit etwas gebeugten Knien, Füße hüftbreit */
const standing = { ankle: [0, 8, 12] as V3, knee: [1, 0, 0.12] as V3, toe: [1, 0, 0.22] as V3 }

/**
 * Beide Beine einzeln, das abgewandte auf einer eigenen Ebene: Es steht hinter Sitz oder Bank und nicht
 * davor. Nur für Blicke, die die rechte Seite zeigen.
 */
const legsAround = (leg: { ankle: V3; knee: V3; toe?: V3 }, layer: number = LAYER.back - 1): Pose['legs'] => [
  leg,
  { ankle: mirror(leg.ankle), knee: mirror(leg.knee), toe: leg.toe && mirror(leg.toe), layer },
]

/** Sitz mit Rückenlehne. hip: Hüfte, lean: Neigung der Lehne */
function chair(s: Scene, hip: V3, lean: number, { high = 64, layer = LAYER.back as number } = {}) {
  const x = hip[0]
  seat(s, layer, x - 16, x + 24, hip[1] - SEAT)
  const low = from(hip, [toward(lean), 4], [toward(lean + 90), BACK + 3.5])
  const top = from(hip, [toward(lean), high], [toward(lean + 90), BACK + 3.5])
  rod(s, layer, from(low, [toward(lean + 90), 5]), from(top, [toward(lean + 90), 5], [toward(lean), -14]), 2)
  pad(s, layer, mix3(low, top, 0.5), [(top[0] - low[0]) / 2, (top[1] - low[1]) / 2, 0], toward(lean - 90), 15)
}

/**
 * Ein Hebel auf jeder Seite des Körpers, starr und drehbar um eine feste waagerechte Achse. points:
 * der rechte Hebel, der erste Punkt ist die Achse. post: Von dort trägt eine Stütze die Achse, ein
 * Querrohr unter dem Sitz verbindet beide.
 */
function levers(s: Scene, points: V3[], { post, layer = LAYER.front }: { post?: V3; layer?: number } = {}) {
  if (post) rod(s, LAYER.back - 1, mirror(post), post, 2.2)
  sides((side) => {
    const on = (p: V3): V3 => (side > 0 ? p : mirror(p))
    const near = side * s.pen.faces(RIGHT) > 0
    const depth = near ? layer : LAYER.farArm - 2
    if (post) rod(s, near ? LAYER.front : LAYER.back - 1, on(post), on(points[0]), 2.2)
    pipe(s, depth, points.map(on), 1.9)
    drum(s, depth, on(points[0]), RIGHT, 4, 6, 'steel', [0.4])
  })
}

/**
 * Butterfly in beide Richtungen. swing: Winkel der Hebel, 0 = gerade nach vorn, 90 = zur Seite.
 * Jeder Hebel dreht sich um eine feste senkrechte Achse unter der Schulter. So bleibt er gleich lang,
 * und der Ellenbogen behält fast denselben Winkel.
 */
function fly(s: Scene, swing: number, reverse: boolean) {
  const hip: V3 = [0, 56, 0]
  const lean = reverse ? 88 : 97
  const axle: V3 = [reverse ? 7 : 1, 78, 23.5]
  const reach = 52.5
  const hand: V3 = [axle[0] + reach * cos(swing), 103, axle[2] + reach * sin(swing)]
  // Der Ellenbogen zeigt mit geschlossenen Armen nach außen, mit offenen nach hinten.
  const arm = { hand, elbow: [-sin(swing), -0.35, cos(swing)] as V3, grip: UP }
  // Von vorn liegen beide Arme vor dem Rumpf, der abgewandte hinter dem näheren.
  const farArm = reverse ? LAYER.farArm : LAYER.front + 3
  person(s, {
    hip,
    lean,
    bend: reverse ? -4 : 0,
    nod: 4,
    arms: [arm, { ...arm, hand: mirror(hand), elbow: mirror(arm.elbow), layer: farArm }],
    legs: reverse
      ? legsAround({ ankle: [20, 8, 22], knee: [1, 0, 0.4], toe: [1, 0, 0.25] })
      : { ankle: [36, 8, 14], knee: [1, 0, 0.3], toe: [1, 0, 0.25] },
  })
  ground(s, 8, 44, 26)
  if (reverse) {
    seat(s, LAYER.back, -18, 18, hip[1] - SEAT)
    rod(s, LAYER.back, [12, 2.4, 0], [34, 2.4, 0], 2.2)
    rod(s, LAYER.back, [34, 2, 0], [34, 96, 0], 2.6)
    foot(s, LAYER.back, 34, 13)
    pad(s, LAYER.farLeg - 2, [20, 88, 0], [0, 21, 0], [-1, 0, 0], 12)
  } else chair(s, hip, lean)
  // Auf jeder Seite des Sitzes eine Säule mit der Achse. Daran schwenkt der Hebel mit dem Griff.
  foot(s, LAYER.back, axle[0], axle[2])
  sides((side) => {
    const on = (p: V3): V3 => (side > 0 ? p : mirror(p))
    const near = side * s.pen.faces(RIGHT) > 0
    const h = on(hand)
    const post = !near ? LAYER.back - 1 : reverse ? LAYER.front : LAYER.behind
    const layer = near ? LAYER.front : reverse ? LAYER.farArm - 2 : LAYER.front - 1
    const out: V3 = [cos(swing), 0, side * sin(swing)]
    const head = () => drum(s, layer, on(axle), UP, 3.3, 9, 'steel')
    rod(s, post, on([axle[0], 2.4, axle[2]]), on(axle), 2.4)
    // Der Hebel setzt außen am Kopf der Säule an. Zeigt er zum Betrachter, liegt er davor, sonst dahinter.
    const toEye = s.pen.faces(out) > 0
    if (toEye) head()
    pipe(s, layer, [from(on(axle), [out, 4.4]), [h[0], axle[1], h[2]], [h[0], 92, h[2]]], 1.8)
    if (!toEye) head()
    rod(s, (near ? LAYER.nearArm : farArm) + LAYER.held, [h[0], 91, h[2]], [h[0], 113, h[2]], 1.7, 'iron')
  })
}

/** Curls im Stand: Der Oberarm bleibt stehen, der Unterarm klappt hoch. angle: Neigung des Unterarms */
function curl(s: Scene, t: number, side: number) {
  const hip: V3 = [0, STAND - 1, 0]
  const lean = mix(89, 92, t)
  const elbow = from(onTrunk({ hip, lean }, TORSO - UPPER + 1, mix(0, 3, t)), [RIGHT, side])
  // Quer gehaltene Hanteln enden etwas tiefer, sonst stößt die Scheibe an die Schulter.
  const angle = mix(-80, side > 20 ? 48 : 58, t)
  const hand = at(elbow, angle, FORE)
  person(s, {
    hip,
    lean,
    nod: mix(4, 0, t),
    arms: { hand, elbow: [-1, -0.25, 0], grip: side > 20 ? toward(angle + 90) : RIGHT },
    legs: standing,
  })
  ground(s, 4, 34, 24)
  return { hand, angle }
}

export const UPPER_BODY: Record<string, Exercise> = {
  // Am schrägen Polster: Beine fest, Gewicht vor der Brust
  hyperextensions: {
    view: [-14, 9],
    still: 0.9,
    draw: (s, t) => {
      const hip: V3 = [12, 84, 0]
      const trunk = { hip, lean: mix(-38, 44, t), bend: mix(16, -4, t) }
      const plate = onTrunk(trunk, 34, 14.5)
      const front = toward(trunk.lean - 90 - trunk.bend * 0.25)
      const ankle = at(hip, 225, 84)
      person(s, {
        ...trunk,
        lap: true,
        nod: mix(6, -4, t),
        arms: { hand: from(plate, [RIGHT, 11], [front, 0.5]), elbow: [-0.4, 0.2, 1], grip: from([0, 0, 0], [toward(trunk.lean), 1]) },
        legs: { ankle: [ankle[0], ankle[1], 10], knee: toward(-45), toe: toward(-45) },
      })
      ground(s, -10, 62, 22)
      drum(s, LAYER.farArm + 1, plate, front, 14, 4, 'iron', [0.7, 0.2])
      const cushion = from(hip, [toward(225), 15], [toward(-45), 13.5])
      pad(s, LAYER.farArm - 4, cushion, from([0, 0, 0], [toward(45), 12]), toward(135), 17)
      rod(s, LAYER.back, from(cushion, [toward(-45), 3]), [cushion[0] + 4, 4, 0], 2.6)
      rod(s, LAYER.back, [-62, 4, 0], [40, 4, 0], 2.6)
      foot(s, LAYER.back, -60, 20)
      foot(s, LAYER.back, 38, 20)
      const sole = from(ankle, [toward(225), 9.5], [toward(-45), 6])
      block(s, LAYER.farLeg - 2, sole, [from([0, 0, 0], [toward(-45), 14]), from([0, 0, 0], [toward(45), 1.4]), [0, 0, 20]], 1, 'steel')
      rod(s, LAYER.back, sole, [sole[0] + 14, 4, 0], 2.2)
      const roll = from(ankle, [toward(45), 7], [toward(135), 8])
      rod(s, LAYER.farLeg + 1, from(sole, [toward(135), 13]), roll, 1.6)
      roller(s, LAYER.nearLeg + 1, roll, 19, 4.4)
    },
  },

  // Am Gerät im Sitzen, die Rolle mit dem oberen Rücken nach hinten drücken
  rueckenstrecker: {
    view: [-30, 9],
    still: 0.8,
    draw: (s, t) => {
      const hip: V3 = [0, 56, 0]
      const trunk = { hip, lean: mix(58, 106, t), bend: mix(20, -8, t) }
      person(s, {
        ...trunk,
        nod: mix(0, 9, t),
        arms: { hand: [30, 69, 15], elbow: [-0.7, -0.3, 0.8], palm: [1, -0.1, -0.15] },
        legs: { ankle: [44, 24, 10], toe: toward(16) },
      })
      ground(s, 10, 50, 22)
      seat(s, LAYER.back, -18, 20, hip[1] - SEAT)
      rod(s, LAYER.back, [0, 4, 0], [58, 4, 0], 2.4)
      block(s, LAYER.back, [50, 15, 0], [from([0, 0, 0], [toward(16), 15]), from([0, 0, 0], [toward(106), 1.4]), [0, 0, 19]], 1, 'steel')
      rod(s, LAYER.back, [52, 14, 0], [56, 4, 0], 2.2)
      // Die Achse liegt neben der Hüfte. So bleibt die Rolle immer an derselben Stelle des Rückens.
      const back = onTrunk(trunk, 38, -16.5)
      levers(s, [[3, 58, 24], from(back, [RIGHT, 24])], { post: [1, 36, 24] })
      roller(s, LAYER.front + 1, back, 22, 5.5)
    },
  },

  'rudern-eng': {
    view: [-34, 10],
    still: 0.85,
    draw: (s, t) => {
      const hip: V3 = [0, 44, 0]
      const grip = mix3([66, 68, 0], [17, 66, 0], t)
      const hook = from(grip, [FORWARD, 9])
      const arm = { hand: from(grip, [RIGHT, 6]), elbow: [-0.6, -0.8, 0.25] as V3, grip: UP }
      // Seil, Griff und der abgewandte Unterarm laufen über dem abgewandten Bein.
      const over = LAYER.farLeg + 1
      person(s, {
        hip,
        lap: true,
        lean: mix(74, 97, t),
        bend: mix(22, -10, t),
        nod: mix(-4, 0, t),
        arms: [arm, { ...arm, hand: mirror(arm.hand), elbow: mirror(arm.elbow), layer: over }],
        legs: { ankle: [74, 40, 11], knee: UP, toe: toward(82) },
      })
      ground(s, 40, 72, 24)
      bench(s, LAYER.back, -22, 34, hip[1] - SEAT)
      block(s, LAYER.farLeg - 2, [84, 40, 0], [[1.6, 0, 0], [0, 17, 0], [0, 0, 21]], 1, 'steel')
      rod(s, LAYER.back, [84, 30, 0], [100, 6, 0], 2.2)
      const roll: V3 = [98, 66, 0]
      tower(s, 106, { high: 118, from: roll, to: roll, lift: 49 * t, picked: 5 })
      cable(s, over, hook, roll)
      pipe(s, over + LAYER.held, [from(grip, [RIGHT, -6], [UP, 5]), hook, from(grip, [RIGHT, -6], [UP, -5])], 1.2, 'iron')
      pipe(s, LAYER.nearArm + LAYER.held, [from(grip, [RIGHT, 6], [UP, 5]), hook, from(grip, [RIGHT, 6], [UP, -5])], 1.2, 'iron')
    },
  },

  'reverse-butterfly': { view: [-58, 9], still: 0.85, draw: (s, t) => fly(s, mix(-10, 95, t), true) },

  butterfly: { view: [62, 9], still: 0.6, draw: (s, t) => fly(s, mix(80, -20, t), false) },

  // Die Stange liegt immer vor Brust und Gesicht. Deshalb liegen beide Arme vor dem Rumpf, auch der
  // abgewandte: Sonst verschwände die Stange zwischen den Händen hinter dem Körper.
  schraegbankdruecken: {
    view: [58, 13],
    still: 0.75,
    draw: (s, t) => {
      const hip: V3 = [0, 54, 0]
      const lean = 142
      const trunk = { hip, lean, bend: -8 }
      // Unten knapp über der oberen Brust, oben über den Schultern
      const bar = mix3(onTrunk(trunk, 34, 17.5), [-35, 142, 0], t)
      person(s, {
        ...trunk,
        lap: true,
        arms: { hand: [bar[0], bar[1], 37], elbow: [0.5, -1, 0.75], bright: true, layer: LAYER.nearArm },
        legs: { ankle: [45, 8, 19], knee: [1, 0.3, 0.25], toe: [1, 0, 0.2] },
      })
      ground(s, -4, 66, 24)
      const seatAt: V3 = [4, hip[1] - SEAT - 3.5, 0]
      pad(s, LAYER.back, seatAt, [17, 0, 0], UP, 14)
      const middle = from(hip, [toward(lean), 32], [toward(lean + 90), BACK + 3.5])
      rod(s, LAYER.back, from(middle, [toward(lean + 90), 4]), [-14, 5, 0], 2.4)
      rod(s, LAYER.back, [8, 40, 0], [14, 5, 0], 2.4)
      rod(s, LAYER.back, [-46, 4, 0], [26, 4, 0], 2.6)
      foot(s, LAYER.back, -45, 18)
      foot(s, LAYER.back, 25, 18)
      // Die Lehne reicht bis hinter den Kopf.
      pad(s, LAYER.back, from(middle, [toward(lean), 6]), from([0, 0, 0], [toward(lean), 42]), toward(lean - 90), 14)
      barbell(s, LAYER.nearArm + LAYER.held, bar, { plates: [19] })
    },
  },

  // Mit der Langhantel. Hammercurls gehen mit Kurzhanteln.
  bizepscurls: {
    view: [66, 8],
    still: 0.7,
    draw: (s, t) => {
      const { hand } = curl(s, t, 20)
      barbell(s, LAYER.nearArm + LAYER.held, [hand[0], hand[1], 0], { half: 62, inner: 40, plates: [13] })
    },
  },

  hammercurls: {
    view: [48, 8],
    still: 0.7,
    draw: (s, t) => {
      const { hand, angle } = curl(s, t, 24)
      dumbbell(s, LAYER.nearArm + LAYER.held, hand, toward(angle + 90))
      dumbbell(s, LAYER.farArm + LAYER.held, mirror(hand), toward(angle + 90))
    },
  },

  // Am Kabelzug, nur die Unterarme bewegen sich
  trizepsdruecken: {
    view: [-30, 8],
    still: 0.85,
    draw: (s, t) => {
      const hip: V3 = [-4, STAND - 2, 0]
      const lean = 81
      const elbow = from(onTrunk({ hip, lean }, TORSO - UPPER + 2, 3), [RIGHT, 20])
      const gripAt = (n: number): V3 => {
        const h = at(elbow, mix(38, -72, n), FORE)
        return [h[0], h[1], 0]
      }
      const grip = gripAt(t)
      const roll: V3 = [36, 186, 0]
      person(s, { hip, lean, nod: 8, arms: { hand: from(grip, [RIGHT, 12]), elbow: [-1, -0.4, 0.3] }, legs: standing })
      ground(s, 14, 50, 24)
      rod(s, LAYER.farArm + LAYER.held, from(grip, [RIGHT, -20]), from(grip, [RIGHT, 14]), 1.5, 'iron')
      // Das Ende der Stange schaut neben der Faust heraus.
      rod(s, LAYER.nearArm + LAYER.hand + 1, from(grip, [RIGHT, 17]), from(grip, [RIGHT, 20]), 1.5, 'iron')
      tower(s, 58, { high: 192, from: roll, to: grip, lift: pulled(roll, gripAt(0), grip), picked: 3 })
    },
  },

  // Die Hebel drehen sich unten am Boden. So laufen die Griffe fast waagerecht nach vorn.
  brustpresse: {
    view: [42, 9],
    still: 0.75,
    draw: (s, t) => {
      const hip: V3 = [0, 56, 0]
      const lean = 98
      const axle: V3 = [31, 7, 31]
      const hand = at([axle[0], axle[1], 23], mix(99, 75, t), 87)
      person(s, {
        hip,
        lean,
        nod: 4,
        arms: { hand, elbow: [-0.5, -0.8, 0.8] },
        legs: { ankle: [38, 8, 14], knee: [1, 0, 0.2], toe: [1, 0, 0.2] },
      })
      ground(s, 10, 50, 24)
      chair(s, hip, lean)
      rod(s, LAYER.back, [4, 2.4, 0], [axle[0], 2.4, 0], 2.2)
      rod(s, LAYER.back, mirror(axle), axle, 2.2)
      // Der nähere Hebel läuft außen an Hand und Unterarm vorbei.
      levers(s, [axle, [hand[0], hand[1], axle[2]], [hand[0], hand[1], 28]], { layer: LAYER.nearArm + LAYER.hand + 1 })
      sides((side) => {
        const layer = (side > 0 ? LAYER.nearArm : LAYER.farArm) + LAYER.held
        rod(s, layer, [hand[0], hand[1], side * 30], [hand[0], hand[1], side * 16], 1.7, 'iron')
      })
    },
  },

  latzug: {
    view: [-44, 9],
    still: 0.85,
    draw: (s, t) => {
      const hip: V3 = [0, 56, 0]
      const bar = mix3([13, 163, 0], [18, 105, 0], t)
      person(s, {
        hip,
        lean: mix(86, 105, t),
        bend: mix(6, -12, t),
        nod: mix(-14, 0, t),
        arms: { hand: [bar[0], bar[1], 37], elbow: [-0.35, -1, 0.35] },
        legs: legsAround({ ankle: [33, 8, 13], knee: FORWARD, toe: FORWARD }, LAYER.farArm - 4),
      })
      ground(s, 14, 52, 22)
      seat(s, LAYER.farArm - 3, -20, 22, hip[1] - SEAT)
      pipe(s, LAYER.farArm + LAYER.held, [[bar[0], bar[1] - 5, -56], [bar[0], bar[1], -44], [bar[0], bar[1], 44], [bar[0], bar[1] - 5, 56]], 1.4, 'iron')
      roller(s, LAYER.behind, [25, 70.5, 0], 21, 4.6)
      tower(s, 56, { high: 188, from: [15, 182, 0], to: bar, lift: 58 * t, picked: 4 })
      rod(s, LAYER.back, [25, 71, 0], [54, 71, 0], 2)
    },
  },

  // Vom Kopfende her: So sind Kopf und Brust auch unten zu sehen.
  bankdruecken: {
    view: [-46, 16],
    still: 0.95,
    draw: (s, t) => {
      const hip: V3 = [0, 55, 0]
      const bar = mix3([-36, 72, 0], [-45, 114, 0], t)
      const grip = 38
      person(s, {
        hip,
        lean: 180,
        lap: true,
        bend: -12,
        arms: { hand: [bar[0], bar[1], grip], elbow: [0.6, -1, 0.7] },
        legs: legsAround({ ankle: [42, 8, 20], knee: [1, 0.4, 0.25], toe: [1, 0, 0.2] }),
      })
      ground(s, -14, 76, 24)
      bench(s, LAYER.back, -82, 18, hip[1] - BACK)
      barbell(s, LAYER.nearArm + LAYER.held, bar, { farLayer: LAYER.farArm + LAYER.held })
      // Der abgewandte Arm liegt hinter dem Rumpf, die Stange aber davor. Deshalb liegt sie ab der
      // Innenseite der abgewandten Faust noch einmal über Brust und Kopf.
      rod(s, LAYER.front, from(bar, [RIGHT, 6 - grip]), from(bar, [RIGHT, 62]), 1.5, 'steel', 0.88)
    },
  },

  liegestuetze: {
    view: [40, 7],
    still: 0.55,
    lowerFirst: true,
    draw: (s, t) => {
      const ankle: V3 = [-122, 21, 0]
      const high = mix(60, 25, t)
      const angle = (Math.asin((high - ankle[1]) / 131) * 180) / Math.PI
      const hip = at(ankle, angle, 84.5)
      person(s, {
        hip,
        lean: angle,
        nod: -10,
        arms: { hand: [8, 4, 27], elbow: [-0.8, 0.5, 0.75], palm: [1, 0, 0.08] },
        legs: { ankle: [ankle[0], ankle[1], 7], knee: toward(angle - 90), toe: toward(-76) },
      })
      ground(s, -50, 90, 22)
    },
  },

  dips: {
    view: [32, 8],
    still: 0.75,
    lowerFirst: true,
    draw: (s, t) => {
      const lean = mix(80, 62, t)
      const shoulder: V3 = [mix(2, 14, t), mix(158, 121, t), 0]
      const hip = at(shoulder, lean + 180, TORSO)
      const knee = at(hip, mix(-80, -72, t), 43)
      const ankle = at(knee, mix(214, 204, t), 42)
      person(s, {
        hip,
        lean,
        nod: 2,
        arms: { hand: [0, 100, 27], elbow: [-1, 0.2, 0.35], grip: FORWARD },
        legs: { ankle: [ankle[0], ankle[1], 7], toe: toward(-70) },
      })
      ground(s, 0, 48, 34)
      sides((side) => {
        const layer = side > 0 ? LAYER.nearArm + LAYER.held : LAYER.farArm + LAYER.held
        const post = side > 0 ? LAYER.nearArm + 1 : LAYER.back
        rod(s, post, [38, 3, side * 27], [38, 100, side * 27], 2.2)
        rod(s, post, [20, 2.4, side * 27], [54, 2.4, side * 27], 2.2)
        rod(s, layer, [-34, 100, side * 27], [40, 100, side * 27], 2.2)
      })
    },
  },

  klimmzuege: {
    view: [-64, 4],
    still: 0.8,
    draw: (s, t) => {
      const shoulder: V3 = [mix(-1, -9, t), mix(148.5, 193, t), 0]
      const lean = mix(89, 101, t)
      const hip = at(shoulder, lean + 180, TORSO)
      const knee = at(hip, mix(-84, -74, t), 43)
      const ankle = at(knee, mix(220, 212, t), 42)
      person(s, {
        hip,
        lean,
        bend: mix(4, -14, t),
        nod: mix(-4, -14, t),
        arms: { hand: [0, 210, 33], elbow: [-0.1, -1, 0.5], layer: LAYER.nearArm },
        legs: { ankle: [ankle[0], ankle[1], 8], toe: at([0, 0, 0], -62, 1) },
      })
      rod(s, LAYER.farArm + LAYER.held, [0, 210, -62], [0, 210, 62], 1.9, 'iron')
      sides((side) => pipe(s, LAYER.farArm + LAYER.held - 1, [[0, 210, side * 58], [0, 222, side * 58]], 2.4))
    },
  },

  // Eine Hand und ein Knie auf der Bank, die Hantel zur Hüfte
  kurzhantelrudern: {
    view: [16, 19],
    still: 0.85,
    draw: (s, t) => {
      const hip: V3 = [0, 91, 0]
      const lean = mix(8, 13, t)
      const hand = mix3([50, 38, 22], [20, 83, 22], t)
      person(s, {
        hip,
        lean,
        bend: mix(6, -4, t),
        nod: -8,
        arms: [
          { hand, elbow: [-0.6, 1, 0.25], grip: FORWARD },
          { hand: [52, 48.5, -7], elbow: [-1, 0, -0.3], palm: FORWARD },
        ],
        legs: [
          { ankle: [-10, 8, 17], toe: [1, 0, 0.15] },
          { ankle: [-41, 52, -10], knee: [0.5, -1, 0], toe: toward(188) },
        ],
      })
      ground(s, 6, 70, 26)
      bench(s, LAYER.back, -56, 72, 45, 13)
      dumbbell(s, LAYER.nearArm + LAYER.held, hand, FORWARD, 8)
    },
  },

  schulterdruecken: {
    view: [60, 8],
    still: 0.45,
    draw: (s, t) => {
      const hand = mix3([9, 152, 37], [3, 201, 23], t)
      person(s, {
        hip: [0, STAND - 1, 0],
        lean: mix(90, 92, t),
        nod: mix(0, -6, t),
        arms: { hand, elbow: [0.25, -1, 0.5] },
        legs: { ...standing, ankle: [0, 8, 14] },
      })
      ground(s, 4, 32, 28)
      dumbbell(s, LAYER.nearArm + LAYER.held, hand)
      dumbbell(s, (s.pen.faces(RIGHT) > 0.5 ? LAYER.farArm : LAYER.nearArm) + LAYER.held, mirror(hand))
    },
  },

  seitheben: {
    view: [64, 8],
    still: 0.95,
    draw: (s, t) => {
      const angle = mix(-74, -1, t)
      const hand: V3 = [mix(9, 13, t), 140 + 58 * sin(angle), 17 + 58 * cos(angle)]
      person(s, {
        hip: [0, STAND - 1, 0],
        lean: 88,
        arms: { hand, elbow: [-1, -0.1, 0.2], grip: FORWARD },
        legs: standing,
      })
      ground(s, 4, 32, 28)
      dumbbell(s, LAYER.nearArm + LAYER.held, hand, FORWARD, 6)
      dumbbell(s, LAYER.nearArm + LAYER.held, mirror(hand), FORWARD, 6)
    },
  },

  // Am Kabelzug, das Seil zum Gesicht. Beide Hälften des Seils behalten ihre Länge: Vorn liegen sie
  // eng beieinander, am Gesicht gehen sie auseinander.
  'face-pulls': {
    view: [-34, 8],
    still: 0.9,
    draw: (s, t) => {
      const hip: V3 = [-2, STAND - 2, 0]
      const handAt = (n: number) => mix3([56, 150, 6], [15, 160, 22], n)
      const knotAt = (n: number): V3 => {
        const h = handAt(n)
        const y = mix(151, 158, n)
        return [h[0] + Math.sqrt(34 * 34 - (h[1] - y) ** 2 - h[2] ** 2), y, 0]
      }
      const hand = handAt(t)
      const knot = knotAt(t)
      const roll: V3 = [111, 156, 0]
      person(s, {
        hip,
        lean: mix(90, 95, t),
        bend: mix(6, -6, t),
        nod: 2,
        arms: { hand, elbow: [-0.4, 0.15, 1], grip: UP },
        legs: standing,
      })
      ground(s, 32, 74, 24)
      sides((side) => {
        const h = side > 0 ? hand : mirror(hand)
        const layer = (side > 0 ? LAYER.nearArm : LAYER.farArm) + LAYER.held
        const out = sub(h, knot)
        rod(s, layer, h, knot, 1.3, 'iron')
        drum(s, layer, from(h, [out, 0.13]), out, 2.4, 3)
      })
      tower(s, 119, { high: 192, from: roll, to: knot, lift: pulled(roll, knotAt(0), knot), picked: 3 })
    },
  },

  crunches: {
    view: [28, 14],
    still: 0.9,
    draw: (s, t) => {
      const bend = mix(6, 62, t)
      const nod = mix(4, 16, t)
      const trunk = { hip: [0, 11, 0] as V3, lean: 180 - bend / 2, bend, bendFrom: 12, nod, lap: true }
      // Eine Stelle neben dem Kopf, vom Nacken aus gemessen. Sie nickt mit.
      const byHead = (up: number, front: number, side: number) =>
        onTrunk(trunk, 51.5 + up * cos(nod) - front * sin(nod), up * sin(nod) + front * cos(nod), side)
      // Die Hände liegen flach am Hinterkopf, ohne zu ziehen. Die Ellenbogen zeigen zur Seite und etwas
      // über den Kopf hinaus, dazu leicht nach hinten: Sonst läge die Hand auf dem eigenen Ärmel.
      const wrist = byHead(10.5, 0, 13)
      const elbow = from(RIGHT, [toward(180 - bend), 0.5], [toward(90 - bend), mix(-0.42, -0.25, t)])
      person(s, {
        ...trunk,
        arms: { hand: wrist, elbow, palm: sub(byHead(24.5, -4.5, 6.5), wrist) },
        legs: { ankle: [44, 8, 11], knee: [0.3, 1, 0], toe: FORWARD },
      })
      ground(s, -10, 72, 24)
    },
  },

  beinheben: {
    view: [24, 14],
    still: 0.7,
    draw: (s, t) => {
      const hip: V3 = [0, 11, 0]
      const angle = mix(7, 84, t)
      const ankle = at(hip, angle, 84.7)
      person(s, {
        hip,
        lean: 180,
        lap: true,
        nod: 8,
        arms: { hand: [2, 5, 27], elbow: [-0.2, 0.2, 1], palm: FORWARD },
        legs: { ankle: [ankle[0], ankle[1], 7], knee: toward(angle + 90), toe: toward(angle + 50) },
      })
      ground(s, 0, 80, 24)
    },
  },

  // Sitzend, den Oberkörper nach vorn einrollen
  bauchmaschine: {
    view: [36, 9],
    still: 0.8,
    draw: (s, t) => {
      const hip: V3 = [0, 56, 0]
      const bend = mix(0, 66, t)
      const trunk = { hip, lean: 96 - bend / 2, bend, bendFrom: 6, nod: mix(4, 14, t) }
      const hand = onTrunk(trunk, 52, 13, 20)
      // Die Hände wandern auf einem Kreis um diese Achse neben der Taille. Der Hebel dreht sich mit
      // ihnen und führt außen an Arm und Schulter vorbei von oben zum Griff.
      const axle: V3 = [-5, 79, 32]
      const turn = (Math.atan2(hand[1] - axle[1], hand[0] - axle[0]) * 180) / Math.PI
      const lever = (deg: number, far: number) => at(axle, turn + deg, far)
      const grip = toward(turn + 28)
      const arm = { hand, elbow: from([0, 0, 0.25], [toward(96 - bend), -0.9], [toward(6 - bend), 0.35]), grip }
      person(s, {
        ...trunk,
        // Die Ellenbogen bleiben am Rumpf und beugen sich mit ihm. Der nähere Unterarm liegt immer vor
        // seinem Ärmel, sonst spränge der Stoff auf halbem Weg davor.
        arms: [{ ...arm, sleeve: LAYER.nearArm - 1 }, { ...arm, hand: mirror(hand), elbow: mirror(arm.elbow), grip: mirror(grip) }],
        legs: { ankle: [36, 14, 12], toe: toward(-8) },
      })
      ground(s, 10, 50, 24)
      chair(s, hip, 97, { high: 56 })
      roller(s, LAYER.nearLeg + 3, [45, 22, 0], 20, 4.6)
      rod(s, LAYER.back, [16, 8, 0], [44, 20, 0], 2)
      levers(s, [axle, lever(58, 25), lever(26, 46), from(hand, [grip, 8])], { post: [2, 36, 32], layer: LAYER.nearArm + 1 })
      sides((side) => {
        const h = side > 0 ? hand : mirror(hand)
        rod(s, (side > 0 ? LAYER.nearArm : LAYER.farArm) + LAYER.held, from(h, [grip, 7]), from(h, [grip, -7]), 1.7, 'iron')
      })
    },
  },
}
