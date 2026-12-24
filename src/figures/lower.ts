// Die Übungen für Beine und Po.
// Wie eine Übung aufgebaut ist, steht in src/figures.ts.

import { ANKLE, BACK, SEAT, SHIN, STAND, THIGH, TORSO, onTrunk, person } from './body'
import { barbell, bench, block, drum, dumbbell, foot, ground, pad, pipe, rod, roller, seat } from './gear'
import { LAYER, type Scene } from './scene'
import type { Exercise } from './exercise'
import { RIGHT, UP, at, cos, dot, from, mirror, mix, sin, sub, times, toward, unit, type V3 } from './space'

const ZERO: V3 = [0, 0, 0]

/** Auf dem Weg von a über b nach c, weich verbunden */
const via = (a: number, b: number, c: number, t: number) => {
  const m = 2 * b - (a + c) / 2
  return (1 - t) * (1 - t) * a + 2 * (1 - t) * t * m + t * t * c
}

/** Höhe der Hände bei x und side, wenn die Arme lang von den Schultern hängen */
function hang(trunk: { hip: V3; lean: number; bend: number }, x: number, side: number) {
  const joint = onTrunk(trunk, TORSO, 0, 17.5)
  const front = sub(onTrunk(trunk, TORSO, 1, 17.5), joint)
  // Die Schulter wandert dem Arm ein Stück entgegen, siehe jointsOf in body.ts.
  const way = unit(sub([x, joint[1] - 58, side], joint))
  const shoulder = from(joint, [front, 2.6 * dot(way, front)])
  return shoulder[1] - Math.sqrt(60.8 ** 2 - (shoulder[0] - x) ** 2 - (shoulder[2] - side) ** 2)
}

/** Sitz mit Lehne für die Beingeräte */
function chair(s: Scene, hip: V3, lean: number, deep = 24) {
  seat(s, LAYER.back, hip[0] - 16, hip[0] + deep, hip[1] - SEAT)
  const middle = from(hip, [toward(lean), 32], [toward(lean + 90), BACK + 3.5])
  rod(s, LAYER.back, from(middle, [toward(lean + 90), 5], [toward(lean), 10]), from(middle, [toward(lean + 90), 5], [toward(lean), -30]), 2)
  pad(s, LAYER.back, middle, from(ZERO, [toward(lean), 27]), toward(lean - 90), 15)
}

/** Adduktoren und Abduktoren. wide: Winkel, um den die Knie nach außen zeigen. cushion: 1 = Polster außen, −1 = innen */
function hips(s: Scene, wide: number, cushion: 1 | -1) {
  const hand: V3 = [-10, 51, 33]
  const elbow: V3 = [-1, 0, 0.5]
  const grip: V3 = [1, 0, 0]
  const hip: V3 = [0, 56, 0]
  const lean = 104
  const ahead: V3 = [cos(wide), 0, sin(wide)]
  const out: V3 = [-sin(wide), 0, cos(wide)]
  // Bein, Fußplatte und Polster hängen an einem Hebel, der sich unter dem Hüftgelenk dreht.
  const on = (far: number, y: number, side = 0): V3 => from([0, y, 9], [ahead, far], [out, side])
  const leg = { ankle: on(47.5, 17), knee: from(ahead, [UP, 0.6]), toe: from(ahead, [UP, 0.06]) }
  // Von rechts vorn gesehen liegt das rechte Bein vor dem linken.
  const left = LAYER.nearLeg - 6
  person(s, {
    hip,
    lean,
    nod: 6,
    // Beide Hände greifen neben dem Sitz, also hinter den Oberschenkeln und Polstern.
    arms: [
      { hand, elbow, grip, layer: LAYER.farLeg, sleeve: LAYER.nearArm },
      { hand: mirror(hand), elbow: mirror(elbow), grip, layer: LAYER.farArm, sleeve: LAYER.shirt + 0.5 },
    ],
    legs: [leg, { ankle: mirror(leg.ankle), knee: mirror(leg.knee), toe: mirror(leg.toe), layer: left }],
  })
  ground(s, 14, 46, 34)
  chair(s, hip, lean, 16)
  rod(s, LAYER.back, [0, 29, -9], [0, 29, 9], 2)
  for (const side of [1, -1]) {
    const turn = (p: V3): V3 => (side > 0 ? p : mirror(p))
    // Außen liegt das Polster schräg am schmaler werdenden Bein an. Sein hinteres Ende bleibt neben dem
    // Hosenbein, sonst spränge es dort, wenn es von vor dem Bein nach dahinter wechselt.
    const tilt = cushion > 0 ? 11 : 0
    const place = turn(on(35, 57.5, cushion * (tilt ? 10.7 : 10)))
    const along = turn(from(ZERO, [ahead, cos(tilt)], [out, -sin(tilt)]))
    const normal = turn(from(ZERO, [out, -cushion * cos(tilt)], [ahead, -sin(tilt)]))
    // Innen liegt es immer vor dem Hosenbein, außen nur, solange der Betrachter auf seinen Rücken schaut.
    const over = cushion < 0 || s.pen.faces(normal) < 0
    pipe(s, LAYER.back, [turn(on(0, 29)), turn(on(33, 27)), from(place, [UP, -7])], 1.8)
    pad(s, (side > 0 ? LAYER.nearLeg : left) + (over ? 3 : -1), place, times(along, 9), normal, 7.5, 2.8)
    rod(s, LAYER.back, turn(on(33, 27)), turn(on(46, 7)), 1.5)
    block(s, LAYER.farLeg - 2, turn(on(53.5, 7.4)), [turn(from(ZERO, [ahead, 13])), [0, 1.2, 0], turn(from(ZERO, [out, 6]))], 0.8, 'steel')
    pipe(s, (side > 0 ? LAYER.farLeg : LAYER.farArm) + LAYER.held, [[1, 51, side * 32], [-20, 51, side * 32], [-20, 43, side * 12]], 1.6, 'iron')
  }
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
      const hand: V3 = [8, 30, 25]
      const arm = { hand, elbow: [-0.8, -0.3, 0.6] as V3, grip: toward(way) }
      person(s, {
        hip,
        lean,
        lap: true,
        nod: 10,
        // Der linke Unterarm liegt hinter Sitz und Lehne.
        arms: [arm, { ...arm, hand: mirror(hand), elbow: mirror(arm.elbow), layer: LAYER.back - 6, sleeve: LAYER.farArm }],
        legs: { ankle: [ankle[0], ankle[1], 16], knee: from(toward(way + 90), [RIGHT, 0.15]), toe: toward(way + 90) },
      })
      ground(s, 32, 82, 26)
      const back = from(hip, [toward(lean), 32], [toward(lean + 90), BACK + 3.5])
      const cushion = from(hip, [toward(way), 5], [toward(way - 90), SEAT + 3.5])
      // Schienen: Stelle in der Entfernung n von der Hüfte, unten stehen sie auf dem Rahmen.
      const rail = (n: number, z: number) => from(at(hip, way, n), [toward(way - 90), 28], [RIGHT, z])
      const low = -17
      const high = 128
      const post = rail(high, 0)[0] - 6
      foot(s, LAYER.back, -46, 22)
      foot(s, LAYER.back, rail(low, 0)[0], 22)
      foot(s, LAYER.back, post, 22)
      rod(s, LAYER.back, [-46, 4, 0], [post, 4, 0], 2.6)
      rod(s, LAYER.back, from(back, [toward(lean + 90), 4]), [back[0] - 2, 4, 0], 2.4)
      rod(s, LAYER.back, from(cushion, [toward(way - 90), 3]), [cushion[0] + 4, 4, 0], 2.4)
      pad(s, LAYER.back, back, from(ZERO, [toward(lean), 30]), toward(lean - 90), 15)
      pad(s, LAYER.back, cushion, from(ZERO, [toward(way), 12]), toward(way + 90), 15)
      // Griff neben dem Sitz
      const grip = at(hand, way, 7)
      pipe(s, LAYER.nearArm + LAYER.held, [at(hand, way, -8), grip, from(grip, [toward(way - 90), 5], [RIGHT, -12])], 1.6, 'iron')
      rod(s, LAYER.back, rail(high, -19), rail(high, 19), 1.9)
      rod(s, LAYER.back, rail(high, 19), [post, 4, 19], 1.9)
      // Der Betrachter schaut von hinten auf die Platte: davor der Schlitten, die Schiene und die Scheibe.
      const sled = from(sole, [toward(way), 15], [toward(way - 90), 12])
      const peg = from(sled, [toward(way), 8])
      const front = LAYER.nearLeg
      drum(s, LAYER.back - 3, from(peg, [RIGHT, -27]), RIGHT, 17, 6, 'iron', [0.7, 0.22])
      rod(s, LAYER.back - 2, rail(high, -19), [post, 4, -19], 1.9)
      rod(s, LAYER.back - 1, rail(low, -19), rail(high, -19), 1.9)
      block(s, front + 1, from(sole, [toward(way + 90), 6]), [from(ZERO, [toward(way), 1.6]), from(ZERO, [toward(way + 90), 24]), [0, 0, 18]], 1, 'iron')
      block(s, front + 2, sled, [from(ZERO, [toward(way), 13]), from(ZERO, [toward(way + 90), 13]), [0, 0, 16]], 1, 'steel')
      rod(s, front + 3, rail(low, 19), rail(high, 19), 1.9)
      drum(s, front + 4, from(peg, [RIGHT, 27]), RIGHT, 17, 6, 'iron', [0.7, 0.22])
      rod(s, front + 4, from(peg, [RIGHT, 30]), from(peg, [RIGHT, 35]), 2)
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
      // Der Hebel dreht sich genau auf Höhe der Knie. An ihm sitzt vor jedem Schienbein eine Rolle.
      const cushion = from(at(knee, angle, SHIN - 8), [toward(angle + 90), 9])
      rod(s, LAYER.nearLeg - 1, from(cushion, [RIGHT, -21]), from(cushion, [RIGHT, 21]), 1.5)
      for (const side of [-1, 1]) {
        const near = side > 0
        const hinge = from(knee, [RIGHT, side * 21])
        pipe(s, near ? LAYER.nearArm + LAYER.held : LAYER.farArm + LAYER.held, [[18, 54, side * 24], [-4, 54, side * 24], [-4, 46, side * 15]], 1.6)
        rod(s, near ? LAYER.nearLeg + 2 : LAYER.back - 1, [20, 46, side * 15], hinge, 2)
        rod(s, near ? LAYER.nearLeg + 2 : LAYER.farLeg - 1, hinge, from(cushion, [RIGHT, side * 21]), 1.8)
        drum(s, near ? LAYER.nearLeg + 2 : LAYER.farLeg - 1, hinge, RIGHT, 4.5, 3, 'steel', [0.4])
        roller(s, near ? LAYER.nearLeg + 1 : LAYER.nearLeg - 1, from(cushion, [RIGHT, side * 10.5]), 8.5, 5)
      }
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
      // Auf dem Bauch liegt die rechte Seite vom Betrachter weg, also bei negativem z.
      const arm = { hand: [-62, 50, -20] as V3, elbow: [0.8, -0.4, -0.7] as V3, grip: UP }
      person(s, {
        hip,
        lean: 3,
        lap: true,
        axes: { forward: [-1, 0, 0], up: UP },
        nod: -14,
        // Der rechte Unterarm liegt hinter der Bank.
        arms: [{ ...arm, layer: LAYER.back - 6, sleeve: LAYER.farArm }, { ...arm, hand: mirror(arm.hand), elbow: mirror(arm.elbow) }],
        legs: { ankle: [ankle[0], ankle[1], -9], knee: [0, -1, 0], toe: toward(angle - 40) },
      })
      ground(s, -4, 80, 24)
      for (const z of [-20, 20]) {
        pipe(s, z > 0 ? LAYER.back : LAYER.back - 6, [[-50, 50, 0], [-62, 42, z]], 1.6)
        rod(s, (z > 0 ? LAYER.nearArm : LAYER.back - 6) + LAYER.held, [-62, 42, z], [-62, 58, z], 1.6, 'iron')
      }
      bench(s, LAYER.back, -64, 38, hip[1] - BACK - 1)
      // Der Hebel dreht sich genau auf Höhe der Knie. An ihm sitzt über jeder Wade eine Rolle.
      const cushion = from(at(knee, angle, SHIN - 8), [toward(angle + 90), 9])
      rod(s, LAYER.farLeg - 1, from(cushion, [RIGHT, -20]), from(cushion, [RIGHT, 20]), 1.5)
      for (const side of [-1, 1]) {
        const near = side > 0
        const hinge = from(knee, [RIGHT, side * 20])
        rod(s, near ? LAYER.nearLeg + 2 : LAYER.back - 1, [30, 52, side * 12], hinge, 2)
        rod(s, near ? LAYER.nearLeg + 2 : LAYER.farLeg - 1, hinge, from(cushion, [RIGHT, side * 20]), 1.8)
        drum(s, near ? LAYER.nearLeg + 2 : LAYER.farLeg - 1, hinge, RIGHT, 4.5, 3, 'steel', [0.4])
        roller(s, near ? LAYER.nearLeg - 0.5 : LAYER.farLeg - 0.5, from(cushion, [RIGHT, side * 11]), 7, 5)
      }
    },
  },

  adduktoren: { view: [74, 16], still: 0.85, draw: (s, t) => hips(s, mix(44, 9, t), -1) },

  abduktoren: { view: [64, 22], still: 1, draw: (s, t) => hips(s, mix(4, 44, t), 1) },

  // Fußballen auf der Kante, Ferse tief und hoch
  wadenheben: {
    view: [-32, 8],
    still: 1,
    draw: (s, t) => {
      const tilt = mix(20, -36, t)
      // Hebt sich die Ferse, rollt der Fuß vom Ballen zur Spitze ab. So rutscht er nicht.
      const roll = 5 * Math.max(0, -tilt / 36)
      const ankle = from([16 + roll, 16.4, 0], [toward(tilt), -13 - roll], [toward(tilt + 90), ANKLE])
      // Der Körper bleibt über dem Ballen.
      const hip: V3 = at(ankle, mix(85, 88.6, t), THIGH + SHIN - 0.7)
      const hand: V3 = [hip[0] + 3, hip[1] - 14, 25]
      person(s, {
        hip,
        lean: mix(87, 89, t),
        arms: { hand, elbow: [-1, 0, 0.2], grip: [1, 0, 0] },
        legs: { ankle: [ankle[0], ankle[1], 10], toe: toward(tilt) },
      })
      ground(s, 16, 40, 24)
      block(s, LAYER.back, [30, 8, 0], [[17, 0, 0], [0, 8, 0], [0, 0, 26]], 1, 'pad')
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
      const bend = mix(-2, -8, t)
      const bar = onTrunk({ hip, lean, bend }, 45, -13.2)
      person(s, {
        hip,
        lean,
        lap: true,
        bend,
        nod: mix(0, -20, t),
        arms: { hand: [bar[0], bar[1], 33], elbow: [-0.5, -1, 0.15] },
        legs: { ankle: [0, ANKLE, 17], knee: [1, 0, 0.42], toe: [1, 0, 0.34] },
      })
      ground(s, 2, 40, 30)
      // Die Scheibe vorn verdeckt die Hand, die Scheibe hinten liegt hinter dem linken Arm.
      barbell(s, LAYER.nearArm + LAYER.hand + 1, bar, { farLayer: LAYER.farArm - 1, plates: [22] })
    },
  },

  kreuzheben: {
    view: [-36, 9],
    still: 0.3,
    draw: (s, t) => {
      // Erst schieben die Beine den Boden weg, die Knie weichen der Stange nach hinten aus. Dann
      // richtet sich der Rücken auf. So streift die Stange an Schienbein und Oberschenkel entlang.
      // Sie hängt dabei an langen Armen.
      const trunk = {
        hip: [via(-33, -26, -2, t), via(58.6, 80, STAND - 0.6, t), 0] as V3,
        lean: via(33, 45, 89, t),
        bend: mix(-4, 0, t),
      }
      const x = via(8.6, 12, 12.4, t)
      const bar: V3 = [x, Math.max(22.5, hang(trunk, x, 28)), 0]
      person(s, {
        ...trunk,
        lap: true,
        nod: mix(-22, 0, t),
        arms: { hand: [bar[0], bar[1], 28], elbow: [-1, 0, 0.2] },
        legs: { ankle: [0, ANKLE, 13], knee: [1, 0, 0.1], toe: [1, 0, 0.12] },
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
      const hip: V3 = [mix(2, -2, t), mix(82, 51, t), 0]
      const lean = 87
      const hand = from(onTrunk({ hip, lean }, TORSO, 0), [UP, -60], [RIGHT, 26], [toward(0), 2])
      person(s, {
        hip,
        lean,
        arms: { hand, elbow: [-1, 0, 0.2], grip: [1, 0, 0] },
        legs: [
          { ankle: [37, ANKLE, 9], toe: [1, 0, 0] },
          { ankle: [-53, 23, -9], knee: [1, -0.4, 0], toe: toward(-66) },
        ],
      })
      ground(s, -4, 64, 22)
      dumbbell(s, LAYER.nearArm + LAYER.held, hand, [1, 0, 0])
      dumbbell(s, LAYER.farArm + LAYER.held, mirror(hand), [1, 0, 0])
    },
  },

  // Schulterblätter auf der Bankkante, die Hüfte nach oben
  'hip-thrust': {
    view: [-24, 10],
    still: 1,
    draw: (s, t) => {
      // Der Rücken kippt über die Bankkante, er rutscht nicht und sinkt nicht ein.
      const edge: V3 = [-43, 42.5, 0]
      const angle = mix(-36, 1, t)
      const shoulder = from(edge, [toward(angle + 90), BACK], [toward(angle), -8])
      const hip = at(shoulder, angle, TORSO)
      // Das Polster der Stange liegt in der Leiste, zwischen Bauch und Oberschenkeln.
      const bar: V3 = [hip[0] + 0.5, hip[1] + mix(16, 13.6, t), 0]
      const arm = { hand: [bar[0], bar[1], 25] as V3, elbow: [-0.5, -0.15, 1] as V3 }
      person(s, {
        hip,
        lean: angle + 180,
        bend: mix(14, 0, t),
        nod: mix(26, 18, t),
        // Der linke Unterarm liegt hinter der Bank.
        arms: [arm, { hand: mirror(arm.hand), elbow: mirror(arm.elbow), layer: LAYER.back - 3, sleeve: LAYER.farArm }],
        legs: { ankle: [40, ANKLE, 13], knee: [0.2, 1, 0.1], toe: [1, 0, 0.1] },
      })
      ground(s, -2, 76, 26)
      block(s, LAYER.back, [-60, 38.5, 0], [[17, 0, 0], [0, 4, 0], [0, 0, 28]], 2, 'pad')
      for (const z of [-20, 20]) {
        rod(s, LAYER.back - 1, [-60, 34, z], [-60, 4, z], 2.4)
        rod(s, LAYER.back - 1, [-74, 2.4, z], [-46, 2.4, z], 2.2)
      }
      rod(s, LAYER.back - 1, [-60, 14, -20], [-60, 14, 20], 2)
      barbell(s, LAYER.nearArm + LAYER.hand + 1, bar, { half: 98, inner: 72, farLayer: LAYER.back - 4, plates: [17] })
      rod(s, LAYER.shirt - 0.5, bar, from(bar, [RIGHT, 72]), 1.5)
      drum(s, LAYER.shirt - 0.5, bar, RIGHT, 3.8, 32, 'pad')
    },
  },
}
