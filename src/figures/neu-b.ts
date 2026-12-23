// Weitere Übungen: Trizeps über Kopf, Rumpf, Kniebeugen am Gerät und an der Bank, Hüfte.
// Wie eine Übung aufgebaut ist, steht in src/figures.ts.

import { ANKLE, BACK, FORE, STAND, TORSO, UPPER, onTrunk, person } from './body'
import { barbell, block, cable, drum, dumbbell, foot, ground, pad, pulley, rod, stack, tower } from './gear'
import { LAYER, type Scene } from './scene'
import type { Exercise } from './exercise'
import { FORWARD, RIGHT, UP, across, at, cos, cross, from, mirror, mix, mix3, sin, sub, times, toward, unit, type V3 } from './space'

const ZERO: V3 = [0, 0, 0]

/** Beide Seiten nacheinander: erst rechts, dann links */
const sides = (draw: (side: 1 | -1) => void) => {
  draw(1)
  draw(-1)
}

/** Zugseil mit zwei Enden: von jeder Hand zum Knoten, an dem das Kabel hängt */
function rope(s: Scene, hand: V3, knot: V3) {
  sides((side) => {
    const h = side > 0 ? hand : mirror(hand)
    const layer = (side > 0 ? LAYER.nearArm : LAYER.farArm) + LAYER.held
    const past = unit(sub(h, knot))
    rod(s, layer, from(h, [past, 5]), knot, 1.3, 'iron')
    // Der Knubbel am Ende, damit die Hand nicht abrutscht
    drum(s, layer, from(h, [past, 5]), past, 2.5, 3)
  })
}

/** Kabelturm im Rücken der Figur, die Rolle oben. x: Platz der Säule */
function towerBehind(s: Scene, x: number, { high, roll, to, lift }: { high: number; roll: V3; to: V3; lift: number }) {
  const layer = LAYER.back
  foot(s, layer, x, 22)
  foot(s, layer, x - 24, 22)
  rod(s, layer, [x, 3, 0], [x - 24, 3, 0], 2.2)
  stack(s, layer, [x - 13, 0, 0], lift, { tall: high - 6, picked: 3 })
  rod(s, layer, [x, 3, 0], [x, high, 0], 2.6)
  rod(s, layer, [x - 24, high, 0], [x + 1, high, 0], 2.6)
  rod(s, layer, [x, high, 0], [roll[0] - 4, high, 0], 2.4)
  pulley(s, layer, [roll[0] - 5, roll[1], 0])
  cable(s, LAYER.farArm + 1, to, roll)
}

/** Medizinball */
function medicineBall(s: Scene, layer: number, center: V3, r = 9.5) {
  const { pen } = s
  s.on(layer, () => {
    // Ein zweiter, leicht gedrehter Kreis füllt die Ecken des ersten. So wird der Ball ganz rund.
    const ball = pen.ball(center, r)
    const turned = { ...ball, xx: ball.xx + 0.3 * cos(16.4), xy: 0.3 * sin(16.4), yy: ball.yy - 0.3 * cos(16.4) }
    pen.form([[ball], [turned]], { tone: 'iron', ink: 0.88 })
    if (!pen.small) pen.ring(center, [0, r * 0.98, 0], [r * 0.55, 0, r * 0.55], 0.45, pen.tones.paper, 0.35)
  })
}

/**
 * Offene Hand mit Daumen, für einen frei ausgestreckten Arm. Sie liegt über der flachen Hand der
 * Figur. wrist: Handgelenk, dir: wohin die Finger zeigen, thumb: auf welcher Seite der Daumen sitzt
 */
function openHand(s: Scene, layer: number, wrist: V3, dir: V3, thumb: V3) {
  const { pen } = s
  if (pen.small) return
  s.on(layer, () => {
    const flat = cross(dir, thumb)
    const part = (along: number, out: number, wide: number, long: number) =>
      pen.disc(from(wrist, [dir, along], [thumb, out]), times(dir, long), times(thumb, wide), times(flat, 1.3))
    pen.form([[part(1, 2.4, 1.6, 2), part(4, 4, 1.5, 1.6), part(7.4, 6, 1.2, 1.5)]], { tone: 'skin', fade: 0.3 })
    pen.form([[part(1, 0, 3.2, 2), part(6, 0, 4.5, 2), part(10.5, -0.1, 4.2, 2), part(14, -0.3, 3.2, 2), part(17.2, -0.5, 2.2, 1.6)]], {
      tone: 'skin',
      fade: 0.25,
    })
    for (const out of [-1.4, 0.7]) pen.line([from(wrist, [dir, 11], [thumb, out]), from(wrist, [dir, 17], [thumb, out - 0.4])], 0.45, pen.tones.ink, 0.55)
  })
}

/**
 * Zeigt ein Bein weit nach hinten, klafft zwischen Po und Hosenbein eine kleine Kerbe. Hier liegt
 * Stoff dahinter. leg: Hüftgelenk und Knie
 */
function crease(s: Scene, { hip, knee }: { hip: V3; knee: V3 }, back: V3, r = 9) {
  const { pen } = s
  const u = unit(sub(knee, hip))
  s.on(LAYER.hips - 1, () => pen.form([[pen.ball(from(hip, [u, 1], [across(back, u), 1]), r), pen.ball(from(hip, [u, 9], [across(back, u), 0.6]), r)]], { tone: 'shorts' }))
}

/**
 * Kragen von hinten: Beugt sich die Figur vom Betrachter weg, verdeckt das T-Shirt den Ansatz des
 * Halses. trunk: Haltung des Oberkörpers
 */
function collar(s: Scene, trunk: Parameters<typeof onTrunk>[0]) {
  const { pen } = s
  const [low, high] = [onTrunk(trunk, 45, -1.4), onTrunk(trunk, 52.5, -1.4)]
  const up = unit(sub(high, low))
  if (pen.faces(up) >= 0) return
  const front = unit(sub(onTrunk(trunk, 50, 5), onTrunk(trunk, 50, 0)))
  const ring = (p: V3, r: number) => pen.disc(p, times(front, r), times(cross(front, up), r + 0.4), times(up, 0.8))
  s.on(LAYER.head + 0.5, () => {
    pen.form([[ring(high, 7.1)]], { tone: 'shirt', shade: 0, ink: 0.8 })
    pen.form([[ring(low, 6.4), ring(mix3(low, high, 0.5), 7), ring(high, 7.1)]], { tone: 'shirt', shade: 0, ink: 0 })
  })
}

/** Bank quer hinter der Figur. x: Mitte, top: Höhe der Liegefläche */
function benchAcross(s: Scene, x: number, top: number, half = 32) {
  block(s, LAYER.back, [x, top - 4, 0], [[14, 0, 0], [0, 4, 0], [0, 0, half]], 2, 'pad')
  for (const z of [-half + 12, half - 12]) {
    rod(s, LAYER.back - 1, [x, top - 8, z], [x, 4, z], 2.4)
    rod(s, LAYER.back - 1, [x - 13, 2.4, z], [x + 13, 2.4, z], 2.2)
  }
  rod(s, LAYER.back - 1, [x, 14, -half + 12], [x, 14, half - 12], 2)
}

export const NEW_B: Record<string, Exercise> = {
  // Mit dem Rücken zum Kabelturm, das Seil hinter dem Kopf. Nur die Unterarme bewegen sich.
  'trizeps-ueberkopf': {
    view: [46, 9],
    still: 0.5,
    draw: (s, t) => {
      const hip: V3 = [0, 86, 0]
      const lean = 62
      const trunk = { hip, lean, bend: -4 }
      // Der Oberarm bleibt neben dem Kopf stehen.
      const shoulder = onTrunk(trunk, TORSO + 4, 2, 15.5)
      const upper = unit(from(toward(64), [RIGHT, 0.1]))
      const elbow = from(shoulder, [upper, UPPER])
      const hand = from(elbow, [unit(from(toward(mix(184, 60, t)), [RIGHT, -0.32])), FORE])
      const { legs } = person(s, {
        ...trunk,
        nod: 2,
        arms: { hand, elbow: upper, grip: UP },
        legs: [
          { ankle: [-48, 15, 11], toe: toward(-34) },
          { ankle: [26, ANKLE, -11], toe: FORWARD },
        ],
      })
      crease(s, legs[0], [-1, 0, 0])
      ground(s, -20, 72, 24)
      const roll: V3 = [-60, 162, 0]
      const knot = from([hand[0], hand[1], 0], [unit(sub(roll, hand)), 13])
      rope(s, hand, knot)
      towerBehind(s, -86, { high: 170, roll, to: knot, lift: 44 * t })
    },
  },

  // Kniend vor dem Kabelturm, das Seil neben dem Kopf. Der Oberkörper rollt sich ein.
  'crunches-kabel': {
    view: [18, 12],
    still: 0.8,
    draw: (s, t) => {
      const hip: V3 = [-14, 48, 0]
      const bend = mix(4, 78, t)
      const trunk = { hip, lean: mix(74, 34, t), bend, bendFrom: 4, nod: mix(4, 22, t) }
      const hand = onTrunk(trunk, 61, 9, 12)
      const { legs } = person(s, {
        ...trunk,
        lap: true,
        arms: { hand, elbow: [0.5, -1, 0.35], grip: UP },
        legs: { ankle: [-42, 9, 9], knee: [1, -0.6, 0], toe: toward(186) },
      })
      crease(s, legs[0], [-1, 0, 0])
      ground(s, 10, 66, 24)
      const roll: V3 = [34, 146, 0]
      const knot = from([hand[0], hand[1], 0], [unit(sub(roll, hand)), 17])
      rope(s, hand, knot)
      tower(s, 56, { high: 152, from: roll, to: knot, lift: 40 * t, picked: 4 })
    },
  },

  // Im Sitzen, zurückgelehnt, den Ball von einer Seite zur anderen
  'russischer-twist': {
    view: [66, 17],
    still: 0.95,
    draw: (s, t) => {
      const way = mix(-1, 1, t)
      const trunk = { hip: [0, 11, 0] as V3, lean: 116, bend: 18, twist: 46 * way, nod: 20, lap: true }
      // Der Ball läuft im Bogen vor der Brust her und kommt neben der Hüfte an.
      const swing = 80 * way
      const ball: V3 = [-16 + 40 * cos(swing), mix(30, 54, cos(swing)), 42 * sin(swing)]
      const side: V3 = [-sin(swing), 0, cos(swing)]
      // Eine Hand liegt vor dem Ball, eine dahinter. Beim Drehen tauschen sie den Platz.
      const before = LAYER.torso + 3
      const behind = LAYER.torso + 0.5
      person(s, {
        ...trunk,
        arms: [
          { hand: from(ball, [side, 9.5]), elbow: [-0.3, -1, 0.5], grip: UP, layer: way > 0.3 ? behind : before },
          { hand: from(ball, [side, -9.5]), elbow: [-0.3, -1, -0.5], grip: UP, layer: way > 0.3 ? before : way > -0.5 ? behind : LAYER.farArm },
        ],
        legs: { ankle: [54, ANKLE, 9], knee: [0.3, 1, 0], toe: FORWARD },
      })
      ground(s, 8, 54, 30)
      medicineBall(s, behind + LAYER.hand + 0.5, ball)
    },
  },

  // Halten: Die Figur atmet nur.
  unterarmstuetz: {
    view: [41, 4],
    still: 1,
    draw: (s) => {
      const ankle: V3 = [-124, 21, 0]
      const angle = 6 + 0.5 * s.breath
      const hip = at(ankle, angle, 84.5)
      person(s, {
        hip,
        lean: angle,
        bend: 6 - 2 * s.breath,
        nod: -8,
        arms: { hand: [38, 5, 13], elbow: [-0.6, -1, 0.1], grip: UP },
        legs: { ankle: [ankle[0], ankle[1], 7], knee: toward(angle - 90), toe: toward(-76) },
      })
      ground(s, -46, 92, 22)
    },
  },

  // Halten auf einem Unterarm, der andere Arm zeigt nach oben
  seitstuetz: {
    view: [27, 9],
    still: 1,
    draw: (s) => {
      const tilt = 18 + 0.5 * s.breath
      const up = toward(tilt)
      const over = toward(tilt + 90)
      const base: V3 = [-84, 9.5, 0]
      const hip = from(base, [up, 84.6])
      const chest = from(hip, [up, TORSO])
      const low = from(chest, [over, -17.5])
      const high = from(chest, [over, 17.5])
      const fingers = unit([-0.1, 1, -0.06])
      const { arms } = person(s, {
        hip,
        lean: 90,
        axes: { forward: RIGHT, up },
        arms: [
          { hand: from(high, [UP, 54], [FORWARD, 2]), elbow: [-0.2, 0, -1], palm: fingers },
          { hand: [low[0] + 4, 5, 30], elbow: [0, -1, -0.4], grip: UP },
        ],
        legs: [
          { ankle: from(base, [over, 5]), toe: RIGHT },
          { ankle: from(base, [over, -5]), toe: RIGHT },
        ],
      })
      openHand(s, LAYER.nearArm + LAYER.hand, arms[0].hand, fingers, across([0.89, 0, -0.45], fingers))
      ground(s, -10, 88, 24)
    },
  },

  // Der Rücken bleibt am Schlitten, der schräg auf Schienen läuft.
  hackenschmidt: {
    view: [34, 9],
    still: 1,
    lowerFirst: true,
    draw: (s, t) => {
      const way = 118
      const ankle: V3 = [40, 27, 13]
      const top: V3 = [-6, 97, 0]
      const hip = at(top, way + 180, 36 * t)
      const trunk = { hip, lean: way, nod: 10 }
      const hand = onTrunk(trunk, 47, 17, 24)
      person(s, {
        ...trunk,
        lap: true,
        arms: { hand, elbow: [0.3, -1, 0.7], grip: toward(way) },
        legs: { ankle, knee: [1, 0.3, 0.25], toe: from(toward(16), [RIGHT, 0.2]) },
      })
      ground(s, 0, 74, 28)
      const back = toward(way + 90)
      // Gestell: schräge Schienen, hinten abgestützt, vorn die Fußplatte
      const low = at(top, way, -82)
      const high = at(top, way, 78)
      sides((side) => {
        const rail: [V3, number][] = [[back, BACK + 11], [RIGHT, side * 19]]
        const upper = from(high, ...rail)
        rod(s, LAYER.back, from(low, ...rail), upper, 2)
        rod(s, LAYER.back - 1, upper, [upper[0] - 8, 4, side * 19], 2)
        rod(s, LAYER.back - 1, [upper[0] - 8, 3, side * 19], [52, 3, side * 19], 2.2)
      })
      foot(s, LAYER.back - 1, from(high, [back, BACK + 11])[0] - 8, 24)
      foot(s, LAYER.back, 52, 24)
      const plate = from([ankle[0], ankle[1], 0], [toward(106), -10], [toward(16), 8])
      rod(s, LAYER.back - 1, from(plate, [toward(16), 14]), [52, 3, 0], 2.2)
      block(s, LAYER.back, plate, [from(ZERO, [toward(16), 21]), from(ZERO, [toward(106), 1.6]), [0, 0, 27]], 1, 'steel')
      // Rückenpolster, Schulterpolster, Griffe und Scheiben fahren mit.
      pad(s, LAYER.back + 1, from(hip, [toward(way), 26], [back, BACK + 3.5]), from(ZERO, [toward(way), 34]), toward(way - 90), 15)
      sides((side) => {
        const near = side > 0
        const cushion = onTrunk(trunk, 57, 1, side * 16)
        const grip = near ? hand : mirror(hand)
        pad(s, near ? LAYER.front : LAYER.torso + 1, cushion, from(ZERO, [toward(way - 90), 9]), toward(way + 180), 6, 3)
        rod(s, (near ? LAYER.nearArm : LAYER.farArm) + LAYER.held, from(grip, [toward(way), 9]), from(grip, [toward(way), -8]), 1.7, 'iron')
        rod(s, near ? LAYER.front - 1 : LAYER.farArm, from(cushion, [toward(way - 90), 8]), from(grip, [toward(way), 9]), 1.7)
        drum(s, near ? LAYER.behind : LAYER.back - 1, from(hip, [toward(way), 30], [back, BACK + 13], [RIGHT, side * 29]), RIGHT, 16, 6, 'iron', [0.7, 0.22])
      })
    },
  },

  // Der hintere Fuß liegt auf der Bank
  'bulgarische-kniebeugen': {
    view: [28, 9],
    still: 1,
    lowerFirst: true,
    draw: (s, t) => {
      const hip: V3 = [mix(-4, -6, t), mix(83, 54, t), 0]
      const lean = mix(84, 74, t)
      const hand = from(onTrunk({ hip, lean }, TORSO, 0), [UP, -60], [RIGHT, 23], [FORWARD, 1])
      person(s, {
        hip,
        lean,
        nod: mix(0, -6, t),
        arms: { hand, elbow: [-1, 0, 0.2], grip: [1, 0, 0] },
        legs: [
          { ankle: [26, ANKLE, 10], toe: FORWARD },
          { ankle: [-58, 48, -9], knee: [0.6, -1, 0], toe: toward(188) },
        ],
      })
      ground(s, -14, 70, 26)
      benchAcross(s, -77, 45)
      dumbbell(s, LAYER.nearArm + LAYER.held, hand, [1, 0, 0])
      dumbbell(s, LAYER.farArm + LAYER.held, mirror(hand), [1, 0, 0])
    },
  },

  // Die Hüfte wandert nach hinten, die Knie bleiben fast gestreckt
  'rumaenisches-kreuzheben': {
    view: [-36, 9],
    still: 1,
    lowerFirst: true,
    draw: (s, t) => {
      const hip: V3 = [mix(-1, -27, t), mix(STAND - 1, 84, t), 0]
      const lean = mix(89, 17, t)
      const trunk = { hip, lean, bend: mix(0, -6, t) }
      const top = onTrunk(trunk, TORSO, 0)
      const x = mix(11, 8, t)
      const reach = Math.sqrt(59.5 ** 2 - (top[0] - x) ** 2 - 9 ** 2)
      const bar: V3 = [x, top[1] - reach, 0]
      person(s, {
        ...trunk,
        lap: true,
        nod: mix(0, -4, t),
        arms: { hand: [bar[0], bar[1], 27], elbow: [-1, 0, 0.2] },
        legs: { ankle: [0, ANKLE, 12], knee: [1, 0, 0.1], toe: [1, 0, 0.1] },
      })
      ground(s, 2, 40, 34)
      collar(s, trunk)
      barbell(s, LAYER.nearLeg + 3, bar, { farLayer: LAYER.farArm - 2, plates: [22.5] })
    },
  },
}
