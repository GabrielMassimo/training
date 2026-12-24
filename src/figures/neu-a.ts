// Weitere Übungen für den Oberkörper: Brust, Rücken, Schultern und Arme.
// Wie eine Übung aufgebaut ist, steht in src/figures.ts.

import { BACK, FORE, SEAT, STAND, TORSO, UPPER, onTrunk, person, type Pose } from './body'
import {
  bench,
  cable,
  drum,
  foot,
  ground,
  pad,
  pipe,
  pulley,
  rod,
  roller,
  seat,
  stack,
  tower,
} from './gear'
import { LAYER, Scene } from './scene'
import type { Exercise } from './exercise'
import {
  FORWARD,
  RIGHT,
  UP,
  across,
  at,
  cos,
  from,
  length,
  mirror,
  mix,
  mix3,
  sin,
  sub,
  times,
  toward,
  unit,
  type V3,
} from './space'

/** Beide Seiten nacheinander: erst rechts, dann links */
const sides = (draw: (side: 1 | -1) => void) => {
  draw(1)
  draw(-1)
}

/** Stand mit etwas gebeugten Knien, Füße hüftbreit */
const standing = { ankle: [0, 8, 12] as V3, knee: [1, 0, 0.12] as V3, toe: [1, 0, 0.22] as V3 }

/** Fast gestreckter Arm, von der Schulter bis zur Faust */
const REACH = 59.5

/** Bügelgriff am Seil: zwei Riemen von den Enden des Griffs zu dem Ring, an dem das Seil beginnt */
function strap(s: Scene, layer: number, hand: V3, axis: V3, ring: V3) {
  pipe(s, layer, [from(hand, [axis, 5.5]), ring, from(hand, [axis, -5.5])], 0.8, 'iron')
  rod(s, layer, from(hand, [axis, 6]), from(hand, [axis, -6]), 1.5, 'iron')
}

/**
 * Kurzhantel in der Faust. Das Ende, das zum Betrachter zeigt, liegt vor der Hand, das andere dahinter.
 * arm: Ebene des Arms, far: Ebene für das abgewandte Ende, wenn auch das Bein davor liegt
 */
function gripped(s: Scene, arm: number, hand: V3, axis: V3, far = arm + LAYER.held) {
  const n = times(axis, s.pen.faces(axis) >= 0 ? 1 : -1)
  const head = (layer: number, side: number) => drum(s, layer, from(hand, [n, side * 10.5]), n, 8, 9, 'iron', [0.55])
  head(far, -1)
  rod(s, far, from(hand, [n, -8]), from(hand, [n, 8]), 1.6)
  head(arm + LAYER.hand + 1, 1)
}

/** Zeichnet in dieselbe Zeichnung, legt aber jeden Teil auf eine andere Ebene. null = weglassen */
function layered(s: Scene, layerFor: (layer: number) => number | null): Scene {
  const scene = new Scene(s.pen, s.glow, s.breath)
  scene.on = (layer, draw) => {
    const to = layerFor(layer)
    if (to !== null) s.on(to, draw)
  }
  return scene
}

/**
 * Schultern hochziehen, von hinten gesehen. Hüfte, Beine und Kopf bleiben, wo sie sind. Das T-Shirt
 * und die Arme stammen aus derselben Haltung mit gestrecktem Rumpf, so wandern nur die Schultern.
 */
function shrug(s: Scene, pose: Pose, lift: number) {
  const { pen, glow } = s
  const isUpper = (layer: number) =>
    layer === LAYER.shirt || [LAYER.nearArm, LAYER.farArm].some((arm) => layer === arm || layer === arm + LAYER.hand)
  // Der Hals steckt im Kragen, deshalb liegt er hinter dem T-Shirt.
  const neck = LAYER.shirt - 2
  person(layered(s, (layer) => (isUpper(layer) ? null : layer === LAYER.shirt + 1 ? neck : layer)), pose)
  const longer = 1 + lift / TORSO
  const raised: Pose = { ...pose, axes: { forward: [1 / longer, 0, 0], up: [0, longer, 0] } }
  person(layered(s, (layer) => (isUpper(layer) ? layer : null)), raised)

  // Der Nacken verdeckt von hinten das Kinn.
  s.on(neck, () => {
    const nape = [60.4, 59, 55, 51].map((y, i) =>
      pen.disc(onTrunk(pose, y, -1), times(FORWARD, 5.4), times(RIGHT, i === 0 ? 4.6 : 5.7)),
    )
    const inside = pen.form([nape], { tone: 'skin', ink: 0, shade: 1.2 })
    pen.hatch(inside, nape, 9, pen.tones.skin.line, { reach: 1.1, gap: 2, alpha: 0.6 })
  })

  // Der Trapezmuskel zieht vom Nacken zu beiden Schultern und spitz den Rücken hinab.
  const spot = (y: number, side: number, front = 0) => onTrunk(raised, y, front, side)
  s.on(LAYER.shirt, () => {
    const inside = new Path2D()
    const edge: [number, number][] = [[52.6, -6], [52.6, 6], [51.6, 18], [36, 18], [22, 0], [36, -18], [51.6, -18]]
    edge.forEach(([y, side], i) => {
      const p = pen.view.flat(spot(y, side))
      if (i === 0) inside.moveTo(p.x, p.y)
      else inside.lineTo(p.x, p.y)
    })
    inside.closePath()
    const alpha = 0.5 + 0.5 * glow.effort
    const shine = (center: V3, along: V3, beside: V3) => {
      pen.glow(inside, center, [along, beside, [3, 0, 0]], alpha)
      pen.fibres(inside, center, along, beside, alpha)
    }
    shine(spot(39, 0, -10), [0, 12, 0], [0, 0, 5.5])
    sides((side) => shine(spot(48.6, side * 10.5, -7), [0, -1.4, side * 9], [0, 4.6, 0]))
    if (pen.small) return
    // Bündchen am Hals
    const collar = Array.from({ length: 13 }, (_, i) => {
      const angle = 85 + (i / 12) * 190
      return spot(53.2, 7.4 * sin(angle), -1.6 + 7 * cos(angle))
    })
    pen.line(collar, 0.55, pen.tones.ink, 0.6)
  })
}

export const NEW_A: Record<string, Exercise> = {
  // --- Brust ---

  kurzhanteldruecken: {
    // Vom Kopfende her: So bleiben Kopf und Brust auch unten frei.
    view: [-50, 17],
    still: 0.95,
    draw: (s, t) => {
      const hip: V3 = [0, 55, 0]
      const hand: V3 = [mix(-36, -45, t), mix(77, 115, t), mix(43, 23, t)]
      person(s, {
        hip,
        lean: 180,
        bend: -12,
        arms: { hand, elbow: [0.6, -1, 0.7] },
        // Der abgewandte Unterschenkel steht hinter der Bank.
        legs: [
          { ankle: [42, 8, 20], knee: [1, 0.4, 0.25], toe: [1, 0, 0.2] },
          { ankle: [42, 8, -20], knee: [1, 0.4, -0.25], toe: [1, 0, -0.2], layer: LAYER.back - 1 },
        ],
      })
      ground(s, -6, 68, 10, 0.34)
      bench(s, LAYER.back, -82, 18, hip[1] - BACK)
      gripped(s, LAYER.nearArm, hand, RIGHT)
      gripped(s, LAYER.farArm, mirror(hand), RIGHT)
    },
  },

  // Zwischen zwei Kabeltürmen, die Hände treffen sich vor der Brust
  'fliegende-kabel': {
    view: [66, 8],
    still: 0.72,
    draw: (s, t) => {
      const trunk = { hip: [-4, 89, 0] as V3, lean: 80 }
      const chest = onTrunk(trunk, TORSO, 0)
      const wide = mix(92, -13, t)
      const down = mix(-4, 27, t)
      // Der Ellenbogen behält seinen Winkel, auch wenn die Schulter mit nach vorn wandert.
      const reach = mix(57.2, 60, t)
      const hand: V3 = [
        chest[0] + reach * cos(wide) * cos(down),
        chest[1] - reach * sin(down),
        17.5 + reach * sin(wide) * cos(down),
      ]
      const roll: V3 = [-6, 178, 84]
      const start: V3 = [chest[0] - 2, chest[1] + 4, 71]
      const lift = length(sub(roll, hand)) - length(sub(roll, start))
      const along = unit(sub(roll, hand))
      const axis = across(UP, along)
      const ring = from(hand, [along, 11])
      person(s, {
        ...trunk,
        nod: 6,
        arms: { hand, elbow: [-0.7, -0.45, 0.8], grip: axis },
        legs: [
          { ankle: [-22, 9, 11], knee: [1, 0, 0.15], toe: [1, -0.12, 0.25] },
          { ankle: [15, 8, -10], knee: [1, 0, -0.1], toe: [1, 0, -0.15] },
        ],
      })
      ground(s, 0, 40, 74)
      sides((side) => {
        const z = side * 92
        const mine = (p: V3): V3 => (side > 0 ? p : mirror(p))
        const layer = LAYER.back
        rod(s, layer, [-34, 2.4, z], [18, 2.4, z], 2.2)
        stack(s, layer, [-20, 0, z], lift, { tall: 178, wide: 8, deep: 12, picked: 3 })
        rod(s, layer, [-6, 3, z], [-6, 186, z], 2.6)
        rod(s, layer, [-30, 186, z], [-2, 186, z], 2.6)
        pulley(s, layer, mine([-6, 180, 86]), RIGHT, 5)
        const held = LAYER.nearArm + LAYER.held
        cable(s, held, mine(ring), mine(roll))
        strap(s, held, mine(hand), mine(axis), mine(ring))
      })
    },
  },

  // --- Rücken ---

  // Vorgebeugt, die Stange zum Bauch
  langhantelrudern: {
    view: [-27, 14],
    still: 0.9,
    draw: (s, t) => {
      const hip: V3 = [-20, 83, 0]
      const trunk = { hip, lean: mix(20, 25, t), bend: mix(6, -8, t) }
      const bar = mix3([25, 38, 0], [6, 80, 0], t)
      // Von hinten gesehen sitzt der Hosenbund über dem Saum des T-Shirts.
      person(layered(s, (layer) => (layer === LAYER.hips ? LAYER.torso + 1 : layer)), {
        ...trunk,
        lap: true,
        nod: -10,
        arms: { hand: [bar[0], bar[1], 24], elbow: [-0.6, 1, 0.35] },
        legs: { ankle: [0, 8, 13], knee: [1, 0, 0.12], toe: [1, 0, 0.15] },
      })
      ground(s, 6, 44, 34)
      // Die nahe Scheibe liegt vor der Hand, das ferne Ende der Stange hinter seiner Scheibe.
      const near = LAYER.nearArm + LAYER.hand + 1
      const far = LAYER.farArm - 2
      const plate = (layer: number, z: number) => drum(s, layer, from(bar, [RIGHT, z]), RIGHT, 19, 4.6, 'iron', [0.72, 0.22])
      rod(s, far, from(bar, [RIGHT, -64]), from(bar, [RIGHT, -84]), 2.2)
      plate(far, -64)
      rod(s, far, from(bar, [RIGHT, -64]), from(bar, [RIGHT, 64]), 1.5)
      plate(near, 64)
      rod(s, near, from(bar, [RIGHT, 66]), from(bar, [RIGHT, 84]), 2.2)
    },
  },

  // Wie Latzug, mit dem engen Griff: Die Hände schauen zueinander.
  'latzug-eng': {
    // Etwas weiter von hinten schaute neben der Säule die Kante des Gewichtsblocks hervor.
    view: [-27, 9],
    still: 0.35,
    draw: (s, t) => {
      const hip: V3 = [0, 56, 0]
      // Oben sind die Arme fast lang. Der Griff kommt am Gesicht vorbei zur oberen Brust.
      const gripAt = (t: number): V3 => [18 + 2 * t - 8.5 * t ** 3, mix(162.5, 103, t), 0]
      const grip = gripAt(t)
      const ring = from(grip, [UP, 9])
      const roll: V3 = [20, 182, 0]
      person(s, {
        hip,
        lean: mix(84, 106, t),
        bend: mix(8, -14, t),
        nod: mix(-14, -2, t),
        arms: { hand: from(grip, [RIGHT, 7]), elbow: [0.1, -1, 0.35], grip: FORWARD },
        // Der abgewandte Unterschenkel steht hinter dem Sitz.
        legs: [{ ankle: [36, 8, 13] }, { ankle: [36, 8, -13], layer: LAYER.farArm - 4 }],
      })
      ground(s, 14, 52, 22)
      seat(s, LAYER.farArm - 3, -20, 22, hip[1] - SEAT)
      sides((side) => {
        const h = from(grip, [RIGHT, side * 7])
        const layer = (side > 0 ? LAYER.nearArm : LAYER.farArm) + LAYER.held
        pipe(s, layer, [ring, from(h, [FORWARD, 6], [UP, 1]), h], 1.1, 'iron')
        rod(s, layer, from(h, [FORWARD, 7]), from(h, [FORWARD, -7]), 1.6, 'iron')
      })
      roller(s, LAYER.behind, [25, 67.5, 0], 21, 4.6)
      rod(s, LAYER.back, [25, 68, 0], [58, 68, 0], 2)
      const lift = length(sub(roll, ring)) - length(sub(roll, from(gripAt(0), [UP, 9])))
      tower(s, 60, { high: 188, from: roll, to: ring, lift, picked: 4 })
    },
  },

  // Am hohen Kabelzug, die gestreckten Arme führen die Stange zu den Oberschenkeln
  'ueberzuege-kabel': {
    view: [-28, 8],
    still: 0.6,
    draw: (s, t) => {
      const trunk = { hip: [-14, STAND - 4, 0] as V3, lean: mix(64, 76, t), bend: mix(4, -4, t) }
      const chest = onTrunk(trunk, TORSO, 0)
      // Oben wandert die Schulter mit, trotzdem bleibt der Arm fast lang.
      const h = at(chest, mix(36, -76, t), REACH + 3.8 * (1 - t))
      const bar: V3 = [h[0], h[1], 0]
      person(s, {
        ...trunk,
        nod: mix(-4, 2, t),
        arms: { hand: [bar[0], bar[1], 17], elbow: [-0.3, -0.4, 1] },
        legs: standing,
      })
      ground(s, 16, 56, 24)
      rod(s, LAYER.farArm + LAYER.held, [bar[0], bar[1], -25], [bar[0], bar[1], 25], 1.5, 'iron')
      const roll: V3 = [62, 184, 0]
      const start = at(onTrunk({ hip: trunk.hip, lean: 64, bend: 4 }, TORSO, 0), 36, REACH + 3.8)
      tower(s, 86, { high: 190, from: roll, to: bar, lift: length(sub(roll, bar)) - length(sub(roll, start)), picked: 3 })
    },
  },

  // --- Schultern ---

  // Am Gerät im Sitzen
  schulterpresse: {
    view: [52, 9],
    still: 0.8,
    draw: (s, t) => {
      const hip: V3 = [0, 56, 0]
      const lean = 95
      // Der Hebel dreht sich hinter dem Kopf um eine feste Achse und nimmt die Hände mit.
      const pivot: V3 = [-42, 125, 0]
      const angle = mix(-4, 44, t)
      const grip = at(pivot, angle, 54.6)
      const hand: V3 = [grip[0], grip[1], 31]
      person(s, {
        hip,
        lean,
        nod: mix(2, -4, t),
        arms: { hand, elbow: [0.3, -1, 0.6] },
        legs: { ankle: [38, 8, 15], knee: [1, 0, 0.2] },
      })
      ground(s, 6, 50, 26)
      seat(s, LAYER.back, -16, 24, hip[1] - SEAT)
      const low = from(hip, [toward(lean), 6], [toward(lean + 90), BACK + 3.5])
      const top = from(low, [toward(lean), 58])
      pad(s, LAYER.back, mix3(low, top, 0.5), times(sub(top, low), 0.5), toward(lean - 90), 14)
      rod(s, LAYER.back - 2, mix3(low, top, 0.5), [pivot[0], (low[1] + top[1]) / 2, 0], 2)
      rod(s, LAYER.back - 2, [pivot[0], 3, 0], [pivot[0], 130, 0], 2.8)
      foot(s, LAYER.back - 2, pivot[0], 24)
      rod(s, LAYER.back - 2, [pivot[0], 2.4, 0], [0, 2.4, 0], 2.2)
      rod(s, LAYER.back - 1, from(pivot, [RIGHT, -43]), from(pivot, [RIGHT, 43]), 2.2)
      sides((side) => {
        const near = side > 0
        const h: V3 = [hand[0], hand[1], hand[2] * side]
        const lever = from(pivot, [RIGHT, side * 43])
        pipe(s, near ? LAYER.front : LAYER.farArm - 2, [lever, from(at(lever, angle, 30), [toward(angle + 90), 3]), [h[0], h[1], side * 43]], 1.9)
        rod(s, (near ? LAYER.nearArm : LAYER.farArm) + LAYER.held, [h[0], h[1], side * 44], from(h, [RIGHT, -side * 7]), 1.7, 'iron')
      })
    },
  },

  // Die Arme bleiben lang, nur die Schultern wandern zu den Ohren.
  schulterheben: {
    view: [-74, 8],
    still: 1,
    draw: (s, t) => {
      const lift = mix(-2.5, 7, t)
      const hand: V3 = [4, 78 + lift, 26]
      shrug(
        s,
        { hip: [0, STAND - 1, 0], lean: 88, nod: -10, arms: { hand, elbow: [-1, 0.1, 0.4], grip: FORWARD }, legs: standing },
        lift,
      )
      ground(s, 4, 32, 28)
      sides((side) => gripped(s, LAYER.nearArm, side > 0 ? hand : mirror(hand), FORWARD, LAYER.farArm))
    },
  },

  // --- Arme ---

  // Die Oberarme liegen auf dem schrägen Pult, nur die Unterarme bewegen sich.
  scottcurls: {
    view: [34, 10],
    still: 0.2,
    draw: (s, t) => {
      const hip: V3 = [-8, 57, 0]
      const trunk = { hip, lean: 80, bend: 8 }
      const slope = -42
      const shoulder = onTrunk(trunk, TORSO, 2)
      const elbow = at(shoulder, slope, UPPER)
      const angle = mix(slope + 12, 76, t)
      const h = at(elbow, angle, FORE)
      const arm = { hand: [h[0], h[1], 14] as V3, elbow: toward(slope - 90), grip: RIGHT }
      // Das Pult steht vor der Brust, beide Arme liegen darauf. Der hintere Ärmel bleibt hinter der Brust.
      const far = LAYER.front + 2
      person(s, {
        ...trunk,
        lap: true,
        nod: 8,
        arms: [arm, { ...arm, hand: mirror(arm.hand), layer: far, sleeve: LAYER.farArm }],
        legs: { ankle: [22, 8, 20], knee: [1, 0, 0.35], toe: [1, 0, 0.3] },
      })
      ground(s, 6, 46, 24)
      seat(s, LAYER.back, -24, 8, hip[1] - SEAT)
      // Unter den Oberarmen: vom Rand vor der Brust bis hinter die Ellenbogen
      const board = from(elbow, [toward(slope - 90), 8], [toward(slope), 2])
      pad(s, LAYER.front, board, times(toward(slope), 13), toward(slope + 90), 26, 3)
      const post = board[0] - 1
      rod(s, LAYER.nearLeg - 2, from(board, [toward(slope - 90), 3]), [post, 4, 0], 2.6)
      rod(s, LAYER.back, [4, 2.4, 0], [post, 2.4, 0], 2.2)
      foot(s, LAYER.back, post, 11)
      // SZ-Stange: Sie ist dort geknickt, wo die Hände greifen. Ihr nahes Stück läuft vor dem Unterarm
      // vorbei, das ferne Ende steckt hinter seiner Scheibe.
      const up = toward(angle + 90)
      const point = (z: number, n = 0): V3 => from([h[0], h[1], z], [up, n])
      const plate = (layer: number, z: number) => drum(s, layer, point(z), RIGHT, 9.5, 4.6, 'iron', [0.72, 0.22])
      const back = far + LAYER.held
      const front = LAYER.nearArm + LAYER.held
      rod(s, back, point(-44), point(-54), 1.8)
      plate(back, -44)
      pipe(s, back, [point(-44), point(-22), point(-15, 2.6), point(-6, -2.2), point(6, -2.2), point(15, 2.6)], 1.4)
      pipe(s, front, [point(15, 2.6), point(22), point(44)], 1.4)
      plate(LAYER.nearArm + LAYER.hand + 1, 44)
      rod(s, LAYER.nearArm + LAYER.hand + 1, point(46), point(54), 1.8)
    },
  },
}
