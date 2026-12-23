// Die Übungen für Beine und Po.
// Wie eine Übung aufgebaut ist, steht in src/figures.ts.

import { ANKLE, BACK, SEAT, SHIN, STAND, THIGH, TORSO, onTrunk, person } from './body'
import { barbell, bench, block, drum, dumbbell, foot, ground, pad, pipe, rod, roller, seat } from './gear'
import { LAYER, type Scene } from './scene'
import type { Exercise } from './exercise'
import { RIGHT, UP, at, cos, from, mirror, mix, sin, toward, type V3 } from './space'

const ZERO: V3 = [0, 0, 0]

/** Auf dem Weg von a über b nach c, weich verbunden */
const via = (a: number, b: number, c: number, t: number) => {
  const m = 2 * b - (a + c) / 2
  return (1 - t) * (1 - t) * a + 2 * (1 - t) * t * m + t * t * c
}

/** Sitz mit Lehne für die Beingeräte */
function chair(s: Scene, hip: V3, lean: number, deep = 24) {
  seat(s, LAYER.back, hip[0] - 16, hip[0] + deep, hip[1] - SEAT)
  const middle = from(hip, [toward(lean), 32], [toward(lean + 90), BACK + 3.5])
  rod(s, LAYER.back, from(middle, [toward(lean + 90), 5], [toward(lean), 10]), from(middle, [toward(lean + 90), 5], [toward(lean), -30]), 2)
  pad(s, LAYER.back, middle, from(ZERO, [toward(lean), 27]), toward(lean - 90), 15)
}

/** Adduktoren und Abduktoren. wide: Winkel, um den die Knie nach außen zeigen. pad: 1 = Polster außen, −1 = innen */
function hips(s: Scene, wide: number, cushion: 1 | -1) {
  const hand: V3 = [-10, 51, 33]
  const elbow: V3 = [-1, 0, 0.5]
  const grip: V3 = [1, 0, 0]
  const hip: V3 = [0, 56, 0]
  const lean = 104
  const knee: V3 = [THIGH * cos(wide), 57, 9 + THIGH * sin(wide)]
  const ankle: V3 = [knee[0] + 5, 17, 9 + (THIGH + 1) * sin(wide)]
  const out: V3 = [-sin(wide), 0, cos(wide)]
  person(s, {
    hip,
    lean,
    nod: 6,
    // Der linke Arm stützt sich hinter dem Oberschenkel ab.
    arms: [
      { hand, elbow, grip },
      { hand: mirror(hand), elbow: mirror(elbow), grip, layer: LAYER.farArm, sleeve: LAYER.shirt + 0.5 },
    ],
    legs: { ankle, knee: [cos(wide), 0.6, sin(wide)], toe: [cos(wide), 0.06, sin(wide)] },
  })
  ground(s, 14, 46, 34)
  chair(s, hip, lean, 16)
  for (const side of [1, -1]) {
    const turn = (p: V3): V3 => (side > 0 ? p : mirror(p))
    const place = turn(from(knee, [out, cushion * 10.4], [UP, 0.5], [[cos(wide), 0, sin(wide)], -8]))
    const along = turn([9 * cos(wide), 0, 9 * sin(wide)])
    const normal = turn(from(ZERO, [out, -cushion]))
    // Je nachdem, ob das Polster zum Betrachter zeigt, liegt es vor oder hinter dem Bein.
    const over = s.pen.faces(normal) < 0
    pipe(s, LAYER.back, [[2, 36, side * 4], turn([ankle[0] * 0.8, 30, ankle[2] * 0.9]), from(place, [UP, -7])], 1.8)
    pad(s, over ? LAYER.nearLeg + 3 : LAYER.nearLeg - 1, place, along, normal, 7.5, 2.8)
    block(s, LAYER.farLeg - 2, turn(from(ankle, [UP, -9.6], [[cos(wide), 0, sin(wide)], 6])), [turn([13 * cos(wide), 0, 13 * sin(wide)]), [0, 1.2, 0], turn(from(ZERO, [out, 6]))], 0.8, 'steel')
    rod(s, LAYER.back, turn(from(ankle, [UP, -10], [[cos(wide), 0, sin(wide)], 2])), turn([ankle[0] * 0.8, 30, ankle[2] * 0.9]), 1.5)
  }
  rod(s, LAYER.nearLeg + 1, [-20, 51, 32], [1, 51, 32], 1.6, 'iron')
  rod(s, LAYER.farArm + LAYER.held, [-20, 51, -32], [1, 51, -32], 1.6, 'iron')
}

export const LOWER_BODY: Record<string, Exercise> = {
  // Zurückgelehnt, den Schlitten schräg nach oben wegdrücken
  beinpresse: {
    view: [26, 9],
    still: 0.6,
    lowerFirst: true,
    draw: (s, t) => {
      const hip: V3 = [0, 36, 0]
      const lean = 134
      const way = 40
      const ankle = at(hip, way, mix(80, 47, t))
      const sole = at(ankle, way, ANKLE + 1.6)
      person(s, {
        hip,
        lean,
        lap: true,
        nod: 10,
        arms: { hand: [8, 30, 25], elbow: [-0.8, -0.3, 0.6], grip: toward(way) },
        legs: { ankle: [ankle[0], ankle[1], 13], knee: from(toward(way + 90), [RIGHT, 0.15]), toe: toward(way + 90) },
      })
      ground(s, 24, 74, 26)
      const back = from(hip, [toward(lean), 32], [toward(lean + 90), BACK + 3.5])
      pad(s, LAYER.back, back, from(ZERO, [toward(lean), 30]), toward(lean - 90), 15)
      pad(s, LAYER.back, from(hip, [toward(way), 5], [toward(way - 90), SEAT + 3.5]), from(ZERO, [toward(way), 12]), toward(way + 90), 15)
      rod(s, LAYER.back, from(back, [toward(lean + 90), 4]), [back[0] - 2, 4, 0], 2.4)
      rod(s, LAYER.back, [-46, 4, 0], [92, 4, 0], 2.6)
      foot(s, LAYER.back, -44, 22)
      foot(s, LAYER.back, 90, 22)
      // Schienen, darauf der Schlitten mit Platte und Scheiben
      const under = from(ZERO, [toward(way - 90), 27])
      for (const z of [-19, 19]) {
        const low = from(at(hip, way, 18), [under, 1], [RIGHT, z])
        const high = from(at(hip, way, 128), [under, 1], [RIGHT, z])
        rod(s, z > 0 ? LAYER.nearLeg - 2 : LAYER.back, low, high, 1.9)
        rod(s, LAYER.back, high, [high[0] - 6, 4, z], 1.9)
      }
      const sled = from(sole, [toward(way), 9], [toward(way - 90), 12])
      block(s, LAYER.farArm - 3, sled, [from(ZERO, [toward(way), 7]), from(ZERO, [toward(way + 90), 13]), [0, 0, 17]], 1, 'steel')
      drum(s, LAYER.farArm - 4, from(sled, [RIGHT, -27]), RIGHT, 17, 6, 'iron', [0.7, 0.22])
      block(s, LAYER.farLeg - 1, from(sole, [toward(way + 90), 6]), [from(ZERO, [toward(way), 1.6]), from(ZERO, [toward(way + 90), 24]), [0, 0, 26]], 1, 'iron')
      rod(s, LAYER.farLeg, from(sled, [RIGHT, 18]), from(sled, [RIGHT, 34]), 2)
      drum(s, LAYER.farLeg, from(sled, [RIGHT, 27]), RIGHT, 17, 6, 'iron', [0.7, 0.22])
    },
  },

  beinstrecker: {
    view: [32, 9],
    still: 0.85,
    draw: (s, t) => {
      const hip: V3 = [0, 62, 0]
      const lean = 104
      const angle = mix(-98, -4, t)
      const knee: V3 = [THIGH, 62, 0]
      const ankle = at(knee, angle, SHIN)
      person(s, {
        hip,
        lean,
        nod: 6,
        arms: { hand: [8, 55, 24], elbow: [-1, 0, 0.5], grip: [1, 0, 0] },
        legs: { ankle: [ankle[0], ankle[1], 10], knee: [0.3, 1, 0], toe: toward(angle + 78) },
      })
      ground(s, 14, 50, 24)
      chair(s, hip, lean, 32)
      rod(s, LAYER.nearLeg + 1, [-4, 54, 24], [18, 54, 24], 1.6)
      const cushion = from(at(knee, angle, SHIN - 5), [toward(angle + 90), 8.5])
      for (const side of [-1, 1]) {
        pipe(s, side > 0 ? LAYER.nearLeg + 2 : LAYER.farLeg - 1, [[THIGH - 1, 60, side * 21], from(cushion, [RIGHT, side * 21])], 1.8)
      }
      rod(s, LAYER.back, [THIGH - 1, 60, -21], [THIGH - 1, 60, 21], 2)
      drum(s, LAYER.nearLeg + 2, [THIGH - 1, 60, 21], RIGHT, 4.5, 3, 'steel', [0.4])
      roller(s, LAYER.nearLeg + 3, cushion, 19, 5)
    },
  },

  // Auf dem Bauch liegend, die Fersen zum Po
  beinbeuger: {
    view: [22, 15],
    still: 0.75,
    draw: (s, t) => {
      const hip: V3 = [0, 72, 0]
      const knee: V3 = [THIGH, 70, 0]
      const angle = mix(4, 108, t)
      const ankle = at(knee, angle, SHIN)
      person(s, {
        hip,
        lean: 3,
        lap: true,
        axes: { forward: [-1, 0, 0], up: UP },
        nod: -14,
        arms: { hand: [-62, 50, 20], elbow: [0.8, -0.4, 0.7], grip: UP },
        legs: { ankle: [ankle[0], ankle[1], 9], knee: [0, -1, 0], toe: toward(angle - 40) },
      })
      ground(s, -4, 80, 24)
      bench(s, LAYER.back, -64, 38, hip[1] - BACK - 1)
      for (const z of [-20, 20]) {
        pipe(s, z > 0 ? LAYER.nearArm + LAYER.held : LAYER.farArm + LAYER.held, [[-62, 58, z], [-62, 40, z]], 1.6, 'iron')
        pipe(s, z > 0 ? LAYER.nearArm - 2 : LAYER.back, [[-46, 51, 0], [-62, 58, z]], 1.6)
      }
      const cushion = from(at(knee, angle, SHIN - 5), [toward(angle + 90), 8.5])
      for (const side of [-1, 1]) {
        pipe(s, side > 0 ? LAYER.nearLeg + 2 : LAYER.farLeg - 1, [[THIGH + 1, 66, side * 20], from(cushion, [RIGHT, side * 20])], 1.8)
      }
      drum(s, LAYER.nearLeg + 2, [THIGH + 1, 66, 20], RIGHT, 4.5, 3, 'steel', [0.4])
      roller(s, LAYER.nearLeg + 1, cushion, 18, 5)
    },
  },

  adduktoren: { view: [74, 16], still: 0.85, draw: (s, t) => hips(s, mix(44, 4, t), -1) },

  abduktoren: { view: [64, 22], still: 1, draw: (s, t) => hips(s, mix(4, 44, t), 1) },

  // Fußballen auf der Kante, Ferse tief und hoch
  wadenheben: {
    view: [-32, 8],
    still: 1,
    draw: (s, t) => {
      const ball: V3 = [16, 17, 0]
      const tilt = mix(20, -36, t)
      const ankle = from(ball, [toward(tilt), -13], [toward(tilt + 90), ANKLE])
      const hip: V3 = [ankle[0] - 1, ankle[1] + THIGH + SHIN - 0.6, 0]
      const hand: V3 = [hip[0] + 3, hip[1] - 14, 25]
      person(s, {
        hip,
        lean: 89,
        arms: { hand, elbow: [-1, 0, 0.2], grip: [1, 0, 0] },
        legs: { ankle: [ankle[0], ankle[1], 10], toe: toward(tilt) },
      })
      ground(s, 14, 40, 24)
      block(s, LAYER.back, [28, 8, 0], [[17, 0, 0], [0, 8, 0], [0, 0, 26]], 1, 'pad')
      dumbbell(s, LAYER.nearArm + LAYER.held, hand, [1, 0, 0])
      dumbbell(s, LAYER.farArm + LAYER.held, mirror(hand), [1, 0, 0])
    },
  },

  kniebeugen: {
    view: [38, 9],
    still: 1,
    lowerFirst: true,
    draw: (s, t) => {
      const lean = mix(85, 54, t)
      const y = mix(STAND - 1, 49, t)
      // Die Stange läuft senkrecht über der Mitte des Fußes.
      const hip: V3 = [4 - 44 * cos(lean) + 11 * sin(lean), y, 0]
      const bar = onTrunk({ hip, lean, bend: -8 }, 45, -12)
      person(s, {
        hip,
        lean,
        lap: true,
        bend: mix(-2, -8, t),
        nod: mix(0, -20, t),
        arms: { hand: [bar[0], bar[1], 37], elbow: [-0.5, -1, 0.15] },
        legs: { ankle: [0, ANKLE, 17], knee: [1, 0, 0.42], toe: [1, 0, 0.34] },
      })
      ground(s, 2, 40, 30)
      barbell(s, LAYER.farArm + LAYER.held, bar, { plates: [22] })
    },
  },

  kreuzheben: {
    view: [-36, 9],
    still: 0.3,
    draw: (s, t) => {
      const hip: V3 = [via(-31, -20, -1, t), via(58, 77, STAND - 1, t), 0]
      const lean = via(33, 47, 89, t)
      const top = onTrunk({ hip, lean }, TORSO, 0)
      const x = mix(7, 11, t)
      const reach = Math.sqrt(59.5 ** 2 - (top[0] - x) ** 2 - 9 ** 2)
      const bar: V3 = [x, Math.max(22.5, top[1] - reach), 0]
      person(s, {
        hip,
        lean,
        lap: true,
        bend: mix(-4, 0, t),
        nod: mix(-22, 0, t),
        arms: { hand: [bar[0], bar[1], 27], elbow: [-1, 0, 0.2] },
        legs: { ankle: [0, ANKLE, 13], knee: [1, 0, 0.15], toe: [1, 0, 0.12] },
      })
      ground(s, 2, 40, 34)
      barbell(s, LAYER.nearLeg + 3, bar, { farLayer: LAYER.farArm - 2, plates: [22.5] })
    },
  },

  ausfallschritte: {
    view: [26, 9],
    still: 1,
    lowerFirst: true,
    draw: (s, t) => {
      const hip: V3 = [mix(-3, 0, t), mix(81, 51, t), 0]
      const lean = 87
      const hand = from(onTrunk({ hip, lean }, TORSO, 0), [UP, -60], [RIGHT, 23], [toward(0), 2])
      person(s, {
        hip,
        lean,
        arms: { hand, elbow: [-1, 0, 0.2], grip: [1, 0, 0] },
        legs: [
          { ankle: [40, ANKLE, 9], toe: [1, 0, 0] },
          { ankle: [-50, 23, -9], knee: [1, -0.4, 0], toe: toward(-66) },
        ],
      })
      ground(s, 0, 62, 22)
      dumbbell(s, LAYER.nearArm + LAYER.held, hand, [1, 0, 0])
      dumbbell(s, LAYER.farArm + LAYER.held, mirror(hand), [1, 0, 0])
    },
  },

  // Schulterblätter auf der Bankkante, die Hüfte nach oben
  'hip-thrust': {
    view: [-24, 10],
    still: 1,
    draw: (s, t) => {
      const shoulder: V3 = [-46, 53, 0]
      const angle = mix(-36, 1, t)
      const hip = at(shoulder, angle, TORSO)
      const lean = angle + 180
      const bar = onTrunk({ hip, lean }, 1, 13)
      person(s, {
        hip,
        lean,
        bend: mix(14, 0, t),
        nod: mix(26, 18, t),
        arms: { hand: [bar[0], bar[1], 30], elbow: [-0.7, -0.5, 0.6] },
        legs: { ankle: [45, ANKLE, 13], knee: [0.2, 1, 0.1], toe: [1, 0, 0.1] },
      })
      ground(s, 0, 76, 26)
      block(s, LAYER.back, [-60, 38.5, 0], [[17, 0, 0], [0, 4, 0], [0, 0, 44]], 2, 'pad')
      for (const z of [-30, 30]) {
        rod(s, LAYER.back - 1, [-60, 34, z], [-60, 4, z], 2.4)
        rod(s, LAYER.back - 1, [-74, 2.4, z], [-46, 2.4, z], 2.2)
      }
      rod(s, LAYER.back - 1, [-60, 14, -30], [-60, 14, 30], 2)
      barbell(s, LAYER.nearArm + LAYER.held, bar, { farLayer: LAYER.farArm + LAYER.held, plates: [17] })
      drum(s, LAYER.nearArm + LAYER.held, bar, RIGHT, 3.8, 30, 'pad')
    },
  },
}
