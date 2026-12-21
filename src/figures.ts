// Strichfiguren zu den Übungen.
//
// Jede Figur ist eine Funktion: Sie bekommt den Stand der Bewegung (0 = Anfang,
// 1 = Ende) und liefert die Linien dazu. Gezeichnet wird auf einem Feld von
// 48 × 48 Einheiten (Dehnfiguren: 48 × 40), der Boden liegt bei y = 45,6. Von der Seite gesehen schaut
// die Figur nach rechts. Am Ende wird jede Figur in die Mitte des Feldes gerückt.
//
// Farben: Körper in gedämpftem Braun, Gerät (Bank, Sitz, Seil, Türrahmen) dünn,
// das, was die Hände oder Füße bewegen (Stange, Griff, Hantel), kräftig in Textfarbe.

export type Pt = [number, number]

interface Dot {
  at: Pt
  r: number
}

interface Pose {
  gear?: Pt[][]
  load?: Pt[][]
  /** Arm und Bein der abgewandten Seite: heller gezeichnet, sie liegen hinter dem Körper. */
  far?: Pt[][]
  body: Pt[][]
  head: Pt
  dots?: Dot[]
  /** false: Die Figur hängt, es gibt keinen Boden. */
  floor?: boolean
  /** Matte statt Bodenlinie, von x bis x. */
  mat?: [number, number]
}

export interface Shape {
  role: 'floor' | 'mat' | 'gear' | 'load' | 'far' | 'body' | 'head' | 'dot'
  /** Bei Linien: die Punkte. */
  points?: string
  /** Bei Kreisen: Mitte und Radius. */
  cx?: number
  cy?: number
  r?: number
}

export interface Figure {
  /** Stand der Bewegung für das Standbild. */
  still: number
  /** Höhe des Zeichenfelds in Einheiten, die Breite ist immer 48. Dehnfiguren haben ein niedrigeres Feld. */
  height: number
  /** Dauer von Anfang zu Ende und zurück in Millisekunden. Fehlt sie, gilt die übliche. */
  period?: number
  /**
   * Nur Dehnfiguren. 'flow': Die Figur wechselt ruhig hin und her. 'hold': Sie geht einmal
   * in die Dehnung und hält sie. Der Kopf einer Dehnfigur ist gefüllt und verdeckt, was hinter ihm liegt.
   */
  stretch?: 'flow' | 'hold'
  /**
   * Nur 'hold': So viel von der Bewegung gibt die Figur beim Halten im Takt des Atmens nach.
   * Fehlt der Wert, gilt der übliche. Bei einem langen Weg in die Dehnung ist er kleiner.
   */
  breath?: number
  shapes: (t: number) => Shape[]
}

const TORSO = 11
const UPPER = 6.5
const FORE = 6
const THIGH = 8
const SHIN = 8
const FOOT = 3.2
const NECK = 3.9
const HEAD_R = 2.8
const FLOOR = 45.6
const RAD = Math.PI / 180

/** Punkt in der Entfernung len von p. 0 Grad zeigt nach rechts, 90 Grad nach unten. */
const at = (p: Pt, deg: number, len: number): Pt => [
  p[0] + len * Math.cos(deg * RAD),
  p[1] + len * Math.sin(deg * RAD),
]

const mix = (a: number, b: number, t: number) => a + (b - a) * t

const mixPt = (a: Pt, b: Pt, t: number): Pt => [mix(a[0], b[0], t), mix(a[1], b[1], t)]

/** Punkt auf dem Weg von a nach b, len von a entfernt. */
function toward(a: Pt, b: Pt, len: number): Pt {
  const dist = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  return [a[0] + ((b[0] - a[0]) * len) / dist, a[1] + ((b[1] - a[1]) * len) / dist]
}

/**
 * Zwei Glieder von a nach b mit einem Gelenk dazwischen. side legt fest, auf welche
 * Seite das Gelenk ausweicht. Liegt b zu weit weg, endet das Glied gestreckt davor.
 */
function limb(a: Pt, b: Pt, l1: number, l2: number, side: 1 | -1): Pt[] {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const dist = Math.hypot(dx, dy) || 0.01
  const d = Math.min(l1 + l2 - 0.01, Math.max(Math.abs(l1 - l2) + 0.01, dist))
  const k = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, l1 * l1 - k * k))
  const ux = dx / dist
  const uy = dy / dist
  return [
    a,
    [a[0] + k * ux - side * h * uy, a[1] + k * uy + side * h * ux],
    [a[0] + d * ux, a[1] + d * uy],
  ]
}

const arm = (shoulder: Pt, hand: Pt, side: 1 | -1) => limb(shoulder, hand, UPPER, FORE, side)

const leg = (hip: Pt, ankle: Pt, side: 1 | -1) => limb(hip, ankle, THIGH, SHIN, side)

/** Beide Arme von vorn als eine Linie: linke Hand, Ellenbogen, Schulter, Ellenbogen, rechte Hand. */
function bothArms(neck: Pt, left: Pt, right: Pt): Pt[] {
  const l = arm(neck, left, -1)
  const r = arm(neck, right, 1)
  return [l[2], l[1], neck, r[1], r[2]]
}

/** Beide Beine von vorn im Stand, mit Füßen. */
const standingLegs = (hip: Pt): Pt[] => [
  [hip[0] - 5.4, 44.4],
  [hip[0] - 3.2, 44],
  hip,
  [hip[0] + 3.2, 44],
  [hip[0] + 5.4, 44.4],
]

/** Bogen von a nach b, in der Mitte um bulge gewölbt: für einen runden oder hängenden Rücken. */
function arc(a: Pt, b: Pt, bulge: number): Pt[] {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = Math.hypot(dx, dy) || 1
  // Senkrecht zur Strecke. Zeigt sie nach rechts, wölbt ein positiver Wert nach oben.
  const nx = dy / len
  const ny = -dx / len
  return [0, 0.2, 0.4, 0.6, 0.8, 1].map((s): Pt => {
    const k = 4 * s * (1 - s) * bulge
    return [a[0] + dx * s + nx * k, a[1] + dy * s + ny * k]
  })
}

type Raw = (t: number) => Pose

// --- Von vorn im Sitzen: Butterfly und Reverse Butterfly ---

function fly(angle: number, pad: boolean): Pose {
  const c = Math.cos(angle * RAD)
  const s = Math.sin(angle * RAD)
  const neck: Pt = [24, 21.5]
  const hip: Pt = [24, 32.5]
  const elbow = (side: number): Pt => [24 + side * 6.5 * c, 22.2 + 2.2 * s]
  const hand = (side: number): Pt => [24 + side * 12.4 * c, 21.4 + 4 * s]
  return {
    gear: pad
      ? [
          [
            [21.3, 24.6],
            [26.7, 24.6],
            [26.7, 31.6],
            [21.3, 31.6],
            [21.3, 24.6],
          ],
        ]
      : [],
    body: [
      [neck, hip],
      [hand(-1), elbow(-1), neck, elbow(1), hand(1)],
      [
        [17.8, 44.4],
        [19.8, 44],
        [20, 36],
        hip,
        [28, 36],
        [28.2, 44],
        [30.2, 44.4],
      ],
    ],
    head: [24, 17.6],
    dots: [
      { at: hand(-1), r: 1.7 },
      { at: hand(1), r: 1.7 },
    ],
  }
}

// --- Von vorn im Sitzen: Adduktoren und Abduktoren ---

/** pad -1: Polster innen am Knie, 1: außen. from und to: halber Abstand der Knie. */
const hipMachine =
  (pad: 1 | -1, from: number, to: number): Raw =>
  (t) => {
    const d = mix(from, to, t)
    const neck: Pt = [24, 21.5]
    const hip: Pt = [24, 32.5]
    const legOf = (s: number): Pt[] => [
      hip,
      [24 + s * d, 36],
      [24 + s * (d * 0.92 + 0.4), 44],
      [24 + s * (d * 0.92 + 2.6), 44.4],
    ]
    const armOf = (s: number): Pt[] => [neck, [24 + s * 5.2, 26.6], [24 + s * 6, 32]]
    const padOf = (s: number): Pt[] => [
      [24 + s * (d + pad * 2), 33.6],
      [24 + s * (d + pad * 2), 38.4],
    ]
    return {
      load: [padOf(-1), padOf(1)],
      body: [[neck, hip], armOf(-1), armOf(1), legOf(-1), legOf(1)],
      head: [24, 17.6],
    }
  }

// --- Curls im Stand: Bizepscurls und Hammercurls ---

const curl =
  (hammer: boolean): Raw =>
  (t) => {
    const shoulder: Pt = [23, 17]
    const elbow = at(shoulder, 93, UPPER)
    const a = mix(82, -62, t)
    const hand = at(elbow, a, FORE)
    const ends: Pt[] = [at(hand, a - 90, 2.5), at(hand, a + 90, 2.5)]
    return {
      load: hammer ? [ends] : [],
      body: [
        [
          [26.2, 44],
          [23, 44],
          [23, 28],
          shoulder,
        ],
        [shoulder, elbow, hand],
      ],
      head: [23, 13.1],
      dots: hammer ? ends.map((p) => ({ at: p, r: 1.5 })) : [{ at: hand, r: 2 }],
    }
  }

type Entry = { still: number; pose: Raw } & Pick<Figure, 'period' | 'stretch' | 'breath'>

/**
 * Dehnfiguren knien, sitzen und liegen: Sie sind breiter als hoch. In einem niedrigeren Feld
 * bleibt über und unter ihnen weniger leer, und sie erscheinen bei gleicher Höhe größer.
 */
const STRETCH_HEIGHT = 40

const RAW: Record<string, Entry> = {
  // Sitzend, das Polster im Rücken nach hinten drücken
  rueckenstrecker: {
    still: 0.75,
    pose: (t) => {
      const hip: Pt = [17, 35.5]
      const a = mix(-50, -102, t)
      const shoulder = at(hip, a, TORSO)
      const elbow = at(shoulder, a + 160, 5.2)
      return {
        gear: [
          [
            [13, 37.4],
            [22.5, 37.4],
          ],
          [
            [17.5, 37.4],
            [17.5, FLOOR],
          ],
          [
            [31.3, 42.8],
            [33.5, 36.8],
          ],
        ],
        body: [
          [hip, shoulder],
          [shoulder, elbow, at(elbow, a - 22, 4.4)],
          [...leg(hip, [30.2, 40.6], -1), [31.6, 37.4]],
        ],
        head: at(shoulder, a, NECK),
        dots: [{ at: at(at(hip, a, 8.6), a - 90, 2.6), r: 1.8 }],
      }
    },
  },

  // Am schrägen Polster: Beine fest, Gewicht vor der Brust, Oberkörper senken und aufrichten
  hyperextensions: {
    still: 0.85,
    pose: (t) => {
      const ankle: Pt = [10, 40.5]
      const hip = at(ankle, -45, 16)
      const a = mix(40, -45, t)
      const shoulder = at(hip, a, TORSO)
      const plate = at(at(hip, a, 7.6), a + 90, 2.7)
      const pad = at(at(ankle, -45, 13), 45, 1.8)
      const sole = at(ankle, 135, 1.3)
      return {
        gear: [
          [at(pad, 135, 2.6), at(pad, -45, 2.6)],
          [pad, [pad[0], FLOOR]],
          [at(sole, 225, 1.4), at(sole, 45, 4.4)],
        ],
        body: [
          [at(ankle, 45, FOOT), ankle, hip, shoulder],
          [shoulder, at(at(hip, a, 5), a + 90, 0.9), plate],
        ],
        head: at(shoulder, a, NECK),
        dots: [{ at: plate, r: 2.4 }],
      }
    },
  },

  // Sitzend am Kabel, Griff zum Bauch
  'rudern-eng': {
    still: 0.8,
    pose: (t) => {
      const hip: Pt = [13.5, 37]
      const a = mix(-80, -96, t)
      const shoulder = at(hip, a, TORSO)
      const pull = arm(shoulder, mixPt([27.2, 29.6], [17.4, 31.8], t), 1)
      const hand = pull[2]
      const pulley: Pt = [42, 30.4]
      const grip = toward(hand, pulley, 3)
      return {
        gear: [
          [
            [9, 39],
            [19, 39],
          ],
          [
            [14, 39],
            [14, FLOOR],
          ],
          [
            [31.2, 31.4],
            [31.2, 41],
          ],
          [grip, pulley],
        ],
        load: [[hand, grip]],
        body: [[hip, shoulder], pull, [...leg(hip, [28.6, 37.4], -1), [29.6, 34.2]]],
        head: at(shoulder, a, NECK),
      }
    },
  },

  'reverse-butterfly': { still: 1, pose: (t) => fly(mix(78, -6, t), true) },

  butterfly: { still: 0.7, pose: (t) => fly(mix(0, 78, t), false) },

  bankdruecken: {
    still: 0.75,
    pose: (t) => {
      const shoulder: Pt = [14, 34.2]
      const hip: Pt = [25, 34.2]
      const elbow = mixPt([16.2, 35.2], [14.4, 27.8], t)
      const hand = mixPt([16.2, 29.4], [14.4, 21.8], t)
      return {
        gear: [
          [
            [6, 36],
            [29, 36],
          ],
          [
            [10, 36],
            [10, FLOOR],
          ],
          [
            [26, 36],
            [26, FLOOR],
          ],
        ],
        body: [
          [shoulder, hip],
          [shoulder, elbow, hand],
          [...leg(hip, [33.5, 44], -1), [36.7, 44]],
        ],
        head: [10.3, 32.6],
        dots: [{ at: hand, r: 3 }],
      }
    },
  },

  bizepscurls: { still: 0.75, pose: curl(false) },

  // Am Kabelzug, nur die Unterarme bewegen sich
  trizepsdruecken: {
    still: 0.8,
    pose: (t) => {
      const hip: Pt = [19.5, 28]
      const shoulder = at(hip, -84, TORSO)
      const elbow = at(shoulder, 86, UPPER)
      const hand = at(elbow, mix(-38, 78, t), FORE)
      const pulley: Pt = [36, 5]
      const grip = toward(hand, pulley, 3)
      return {
        gear: [
          [
            [38.5, 4],
            [38.5, FLOOR],
          ],
          [[38.5, 5], pulley],
          [grip, pulley],
        ],
        load: [[hand, grip]],
        body: [
          [[23, 44], [19.8, 44], hip, shoulder],
          [shoulder, elbow, hand],
        ],
        head: at(shoulder, -80, NECK),
      }
    },
  },

  brustpresse: {
    still: 0.8,
    pose: (t) => {
      const hip: Pt = [17, 36]
      const shoulder = at(hip, -95, TORSO)
      const push = arm(
        shoulder,
        mixPt([shoulder[0] + 1.6, shoulder[1] + 2.6], [shoulder[0] + 11.6, shoulder[1] + 1.2], t),
        1,
      )
      const hand = push[2]
      return {
        gear: [
          [
            [13.9, 23.6],
            [15.2, 37.8],
            [23.5, 37.8],
          ],
          [
            [19, 37.8],
            [19, FLOOR],
          ],
          [[26, 8], hand],
        ],
        body: [[hip, shoulder], push, [...leg(hip, [25.6, 44], -1), [28.8, 44]]],
        head: at(shoulder, -92, NECK),
        dots: [{ at: hand, r: 1.7 }],
      }
    },
  },

  latzug: {
    still: 0.8,
    pose: (t) => {
      const hip: Pt = [20, 35.6]
      const a = mix(-88, -104, t)
      const shoulder = at(hip, a, TORSO)
      const pull = arm(shoulder, mixPt([25.2, 13.2], [22.8, 23.6], t), 1)
      const hand = pull[2]
      return {
        gear: [
          [
            [15.5, 37.5],
            [25, 37.5],
          ],
          [
            [20, 37.5],
            [20, FLOOR],
          ],
          [hand, [27.5, 2]],
        ],
        body: [[hip, shoulder], pull, [...leg(hip, [28.6, 43.8], -1), [31.8, 44]]],
        head: at(shoulder, a, NECK),
        dots: [{ at: hand, r: 1.8 }],
      }
    },
  },

  // Zurückgelehnt, die Platte schräg nach oben wegdrücken
  beinpresse: {
    still: 0.35,
    pose: (t) => {
      const hip: Pt = [15, 38]
      const shoulder = at(hip, -135, TORSO)
      const ankle = mixPt([22.6, 32.8], [27.4, 29.4], t)
      const sole = at(ankle, -35, 1.4)
      return {
        gear: [
          [
            [4.4, 29.8],
            [14.8, 40.2],
            [19.5, 40.2],
          ],
          [
            [10, 35.4],
            [10, FLOOR],
          ],
          [
            [17.5, 42],
            [37, 28.3],
          ],
        ],
        load: [[at(sole, 55, 3.2), at(sole, -125, 5.6)]],
        body: [
          [hip, shoulder],
          [...leg(hip, ankle, -1), at(ankle, -125, FOOT)],
        ],
        head: at(shoulder, -122, NECK),
      }
    },
  },

  beinstrecker: {
    still: 0.85,
    pose: (t) => {
      const hip: Pt = [16, 33]
      const shoulder = at(hip, -100, TORSO)
      const knee: Pt = [24, 33]
      const a = mix(98, -6, t)
      const ankle = at(knee, a, SHIN)
      return {
        gear: [
          [
            [11.9, 21.4],
            [14, 34.9],
            [22.6, 34.9],
          ],
          [
            [18, 34.9],
            [18, FLOOR],
          ],
        ],
        body: [
          [shoulder, hip, knee, ankle, at(ankle, a - 90, FOOT)],
          arm(shoulder, [17.6, 31.6], 1),
        ],
        head: at(shoulder, -97, NECK),
        dots: [{ at: at(at(knee, a, 6.4), a - 90, 2.3), r: 1.7 }],
      }
    },
  },

  // Auf dem Bauch liegend, die Fersen zum Po
  beinbeuger: {
    still: 0.8,
    pose: (t) => {
      const shoulder: Pt = [12, 33.8]
      const hip: Pt = [23, 33.8]
      const knee: Pt = [31, 33.8]
      const a = mix(4, -112, t)
      const ankle = at(knee, a, SHIN)
      return {
        gear: [
          [
            [7, 35.7],
            [30, 35.7],
          ],
          [
            [11, 35.7],
            [11, FLOOR],
          ],
          [
            [26, 35.7],
            [26, FLOOR],
          ],
        ],
        body: [
          [shoulder, hip, knee, ankle, at(ankle, a + 90, 2.8)],
          [shoulder, [14.4, 37.4], [11.4, 39.8]],
        ],
        head: [8.3, 32.5],
        dots: [{ at: at(at(knee, a, 6.6), a - 90, 2.3), r: 1.7 }],
      }
    },
  },

  adduktoren: { still: 0.3, pose: hipMachine(-1, 10, 3.6) },

  abduktoren: { still: 0.85, pose: hipMachine(1, 3.4, 10) },

  // Fußballen auf der Kante, Ferse tief und hoch
  wadenheben: {
    still: 1,
    pose: (t) => {
      const ball: Pt = [24.6, 39.6]
      const ankle = at(ball, mix(152, 226, t), FOOT)
      const hip: Pt = [ankle[0] + 0.5, ankle[1] - 16]
      const shoulder: Pt = [hip[0], hip[1] - TORSO]
      return {
        gear: [
          [
            [23, FLOOR],
            [23, 41],
            [36, 41],
          ],
        ],
        body: [
          [ball, ankle, hip, shoulder],
          [shoulder, at(shoulder, 86, 12.3)],
        ],
        head: [shoulder[0], shoulder[1] - NECK],
      }
    },
  },

  schraegbankdruecken: {
    still: 0.75,
    pose: (t) => {
      const hip: Pt = [25, 36.6]
      const shoulder = at(hip, 210, TORSO)
      const elbow = mixPt([19.4, 33.2], [15.7, 25], t)
      const hand = mixPt([19.6, 27.4], [15.9, 19], t)
      return {
        gear: [
          [
            [10.6, 30.2],
            [25.2, 38.6],
            [29.6, 38.6],
          ],
          [
            [19.5, 35.4],
            [19.5, FLOOR],
          ],
        ],
        body: [
          [hip, shoulder],
          [shoulder, elbow, hand],
          [...leg(hip, [34.4, 44], -1), [37.6, 44]],
        ],
        head: at(shoulder, 226, NECK),
        dots: [{ at: hand, r: 3 }],
      }
    },
  },

  liegestuetze: {
    still: 0.6,
    pose: (t) => {
      const toe: Pt = [7, 43.8]
      const a = mix(-27, -9, t)
      const shoulder = at(toe, a, 27)
      return {
        body: [
          [toe, shoulder],
          arm(shoulder, [33, 43.8], 1),
        ],
        head: at(shoulder, a - 12, 4.3),
      }
    },
  },

  dips: {
    still: 0.7,
    pose: (t) => {
      const shoulder = mixPt([23, 14.8], [25, 21.6], t)
      const a = mix(-80, -68, t)
      const hip = at(shoulder, a + 180, TORSO)
      const knee = at(hip, 80, THIGH)
      const ankle = at(knee, mix(150, 163, t), SHIN)
      return {
        gear: [
          [
            [35.5, 27],
            [35.5, FLOOR],
          ],
        ],
        load: [
          [
            [17, 27],
            [35.5, 27],
          ],
        ],
        body: [
          [shoulder, hip, knee, ankle],
          arm(shoulder, [24, 27], 1),
        ],
        head: at(shoulder, a + 6, NECK),
      }
    },
  },

  klimmzuege: {
    still: 0.8,
    pose: (t) => {
      const y = mix(19.3, 8.6, t)
      const neck: Pt = [24, y]
      const hip: Pt = [24, y + TORSO]
      return {
        load: [
          [
            [11, 8],
            [37, 8],
          ],
        ],
        body: [
          [neck, hip],
          bothArms(neck, [19, 8], [29, 8]),
          [[21.5, y + 26.5], hip, [26.5, y + 26.5]],
        ],
        head: [24, y - NECK],
        floor: false,
      }
    },
  },

  // Eine Hand und ein Knie auf der Bank, die Hantel zur Hüfte
  kurzhantelrudern: {
    still: 0.85,
    pose: (t) => {
      const hip: Pt = [14, 28.3]
      const shoulder = at(hip, -15, TORSO)
      const pull = arm(shoulder, mixPt([24, 36.4], [19.6, 29.6], t), 1)
      return {
        gear: [
          [
            [4.5, 37.8],
            [32, 37.8],
          ],
          [
            [8, 37.8],
            [8, FLOOR],
          ],
          [
            [28.5, 37.8],
            [28.5, FLOOR],
          ],
        ],
        body: [
          [hip, shoulder],
          arm(shoulder, [29.6, 36.3], -1),
          [hip, [15.2, 36.2], [7.4, 36.2]],
          [...leg(hip, [17, 43.9], -1), [20.2, 44]],
          pull,
        ],
        head: at(shoulder, -8, NECK),
        dots: [{ at: pull[2], r: 2 }],
      }
    },
  },

  schulterdruecken: {
    still: 0.35,
    pose: (t) => {
      const neck: Pt = [24, 17]
      const hip: Pt = [24, 28]
      const arms = bothArms(neck, mixPt([16.4, 12.4], [19.6, 5.9], t), mixPt([31.6, 12.4], [28.4, 5.9], t))
      return {
        body: [[neck, hip], arms, standingLegs(hip)],
        head: [24, 13.1],
        dots: [
          { at: arms[0], r: 2 },
          { at: arms[4], r: 2 },
        ],
      }
    },
  },

  seitheben: {
    still: 0.9,
    pose: (t) => {
      const neck: Pt = [24, 17]
      const hip: Pt = [24, 28]
      const a = mix(76, 4, t)
      const elbow = (s: number): Pt => [24 + s * 6.5 * Math.cos((a + 8) * RAD), 17 + 6.5 * Math.sin((a + 8) * RAD)]
      const hand = (s: number): Pt => [24 + s * 12.3 * Math.cos(a * RAD), 17 + 12.3 * Math.sin(a * RAD)]
      return {
        body: [[neck, hip], [hand(-1), elbow(-1), neck, elbow(1), hand(1)], standingLegs(hip)],
        head: [24, 13.1],
        dots: [
          { at: hand(-1), r: 2 },
          { at: hand(1), r: 2 },
        ],
      }
    },
  },

  // Am Kabelzug, das Seil zum Gesicht
  'face-pulls': {
    still: 0.9,
    pose: (t) => {
      const hip: Pt = [18.5, 28]
      const shoulder = at(hip, -96, TORSO)
      const elbow = mixPt([23.4, 17.4], [18.6, 18], t)
      const hand = mixPt([29.4, 15.6], [21.9, 12.6], t)
      const pulley: Pt = [38, 14.6]
      const grip = toward(hand, pulley, 3)
      return {
        gear: [
          [
            [40, 6],
            [40, FLOOR],
          ],
          [[40, 14.6], pulley],
          [grip, pulley],
        ],
        load: [[hand, grip]],
        body: [
          [[22.2, 44], [19, 44], hip, shoulder],
          [shoulder, elbow, hand],
        ],
        head: at(shoulder, -100, NECK),
      }
    },
  },

  hammercurls: { still: 0.7, pose: curl(true) },

  crunches: {
    still: 0.9,
    pose: (t) => {
      const hip: Pt = [26, 43]
      const waist: Pt = [21, 43]
      const a = mix(180, 222, t)
      const shoulder = at(waist, a, 6)
      const head = at(shoulder, a + 20, NECK)
      return {
        body: [
          [shoulder, waist, hip, at(hip, -50, THIGH), [35.2, 43.4], [38.4, 43.8]],
          arm(shoulder, at(head, a + 90, HEAD_R + 0.9), 1),
        ],
        head,
      }
    },
  },

  beinheben: {
    still: 0.6,
    pose: (t) => {
      const shoulder: Pt = [12, 43]
      const hip: Pt = [23, 43]
      const a = mix(-9, -84, t)
      const foot = at(hip, a, 16)
      return {
        body: [[shoulder, hip, foot, at(foot, a - 90, 2.6)]],
        head: [8.4, 41.6],
      }
    },
  },

  // Sitzend, den Oberkörper nach vorn einrollen
  bauchmaschine: {
    still: 0.8,
    pose: (t) => {
      const hip: Pt = [18, 35.2]
      const waist = at(hip, -92, 5)
      const a = mix(-92, -38, t)
      const shoulder = at(waist, a, 6)
      const hold = arm(shoulder, at(shoulder, a + 112, 3.7), 1)
      return {
        gear: [
          [
            [15.4, 22.6],
            [15.9, 37.1],
            [24.5, 37.1],
          ],
          [
            [19.5, 37.1],
            [19.5, FLOOR],
          ],
        ],
        body: [[hip, waist, shoulder], hold, [...leg(hip, [26.4, 43.6], -1), [29.6, 43.9]]],
        head: at(shoulder, a + 8, NECK),
        dots: [{ at: hold[2], r: 1.7 }],
      }
    },
  },

  kniebeugen: {
    still: 1,
    pose: (t) => {
      const hip = mixPt([24, 28], [19.2, 35.4], t)
      const a = mix(-90, -60, t)
      const shoulder = at(hip, a, TORSO)
      const bar = at(at(shoulder, a, -1.4), a - 90, 3)
      return {
        body: [
          [[27.2, 44], ...leg(hip, [24, 44], -1).reverse(), shoulder],
          arm(shoulder, bar, -1),
        ],
        head: at(shoulder, a, NECK),
        dots: [{ at: bar, r: 2.2 }],
      }
    },
  },

  kreuzheben: {
    still: 0.25,
    pose: (t) => {
      const hip = mixPt([16, 33], [23, 28], t)
      const a = mix(-20, -90, t)
      const shoulder = at(hip, a, TORSO)
      const hand = at(shoulder, mix(90, 84, t), 12.4)
      return {
        body: [
          [[26.2, 44], ...leg(hip, [23, 44], -1).reverse(), shoulder],
          [shoulder, hand],
        ],
        head: at(shoulder, mix(-36, -90, t), NECK),
        dots: [{ at: hand, r: 3.6 }],
      }
    },
  },

  ausfallschritte: {
    still: 1,
    pose: (t) => {
      const hip: Pt = [22, mix(31, 36, t)]
      const shoulder: Pt = [22, hip[1] - TORSO]
      const hand = at(shoulder, 88, 12.3)
      return {
        body: [
          [shoulder, hip],
          [...leg(hip, [31, 44], -1), [34.2, 44]],
          [...leg(hip, [12, 41.6], -1), [13.8, 44.2]],
          [shoulder, hand],
        ],
        head: [22, shoulder[1] - NECK],
        dots: [{ at: hand, r: 2 }],
      }
    },
  },

  // Schulterblätter auf der Bankkante, die Hüfte nach oben
  'hip-thrust': {
    still: 1,
    pose: (t) => {
      const shoulder: Pt = [15, 36.4]
      const hip = at(shoulder, mix(31, 0, t), TORSO)
      const bar: Pt = [hip[0] + 0.4, hip[1] - 3]
      return {
        gear: [
          [
            [4, 38.2],
            [14.6, 38.2],
          ],
          [
            [6, 38.2],
            [6, FLOOR],
          ],
          [
            [12.6, 38.2],
            [12.6, FLOOR],
          ],
        ],
        body: [
          [shoulder, hip],
          [...leg(hip, [34, 44], -1), [37.2, 44]],
          arm(shoulder, bar, -1),
        ],
        head: at(shoulder, mix(228, 200, t), NECK),
        dots: [{ at: bar, r: 2.4 }],
      }
    },
  },

  // --- Dehnen (src/stretching.ts) ---
  // 0 ist die lockere Haltung, 1 die gedehnte. Der abgewandte Arm und das abgewandte Bein
  // sind heller, unter der Figur liegt eine Matte. 'hold': Die Figur geht einmal in die
  // Dehnung und hält sie. 'flow' (Katze-Kuh): Sie wechselt die ganze Zeit hin und her.

  'dehnen-katze-kuh': {
    // 0 = Kuh: Rücken hängt durch, Blick nach vorn. 1 = Katze: Rücken rund, Kopf hängt.
    still: 1,
    period: 7000,
    stretch: 'flow',
    pose: (t) => {
      const hip: Pt = [14, 36]
      const shoulder: Pt = [24.4, 31.9]
      return {
        mat: [2, 31],
        far: [
          [hip, [16.6, 44], [8.8, 44.2]],
          arm(shoulder, [27.2, 44.2], 1),
        ],
        body: [
          arc(hip, shoulder, mix(-1.8, 3, t)),
          [hip, [14.4, 44], [6.6, 44.2], [3.8, 44.6]],
          arm(shoulder, [25, 44.2], 1),
        ],
        head: at(shoulder, mix(-35, 30, t), NECK),
      }
    },
  },
  'dehnen-kindhaltung': {
    // 0 = auf Händen und Knien. 1 = Gesäß auf den Fersen, Stirn fast am Boden.
    still: 1,
    stretch: 'hold',
    breath: 0.05,
    pose: (t) => {
      const knee: Pt = [23, 44]
      // Die Hüfte wandert im Bogen um das Knie nach hinten, die Hände schieben sich nach vorn.
      const hip = at(knee, mix(-92, -152.5, t), THIGH)
      const shoulder = at(hip, mix(-21.5, -10.3, t), mix(11, 10.7, t))
      const hand = mixPt([33.6, 44.2], [38.2, 43.6], t)
      return {
        mat: [10, 41],
        body: [
          [[12.4, 44.6], [15, 44.2], knee, hip],
          arc(hip, shoulder, mix(0.7, 2, t)),
          // Der Arm liegt am Ende lang nach vorn und verschwindet hinter dem Kopf.
          arm(shoulder, hand, 1),
        ],
        head: at(shoulder, mix(-25, 52, t), mix(NECK, 4.7, t)),
      }
    },
  },
  'dehnen-hueftbeuger': {
    // 0 = aufrecht im Kniestand. 1 = Becken nach vorn und unten geschoben.
    still: 1,
    stretch: 'hold',
    pose: (t) => {
      const hip = mixPt([21.4, 36.7], [23.9, 38.4], t)
      const shoulder: Pt = [hip[0] + 0.5, hip[1] - TORSO]
      const front = leg(hip, [31.2, 44], -1)
      return {
        mat: [5, 37],
        // Das hintere Bein kniet. Es gehört zur abgewandten Seite.
        far: [
          [hip, [18.2, 44], [10.2, 44.3], [7.6, 44.6]],
          arm(shoulder, [hip[0] + 1.6, hip[1] - 0.6], 1),
        ],
        body: [
          [shoulder, hip],
          [...front, [34.6, 44]],
          arm(shoulder, [front[1][0] - 0.8, front[1][1] - 0.4], 1),
        ],
        head: at(shoulder, -86, NECK),
      }
    },
  },
  'dehnen-vorbeuge': {
    // 0 = aufrecht im Sitzen, Hände an den Knien. 1 = nach vorn geneigt, Hände an den Knöcheln.
    still: 1,
    stretch: 'hold',
    pose: (t) => {
      const hip: Pt = [12, 43.2]
      const lean = mix(-76, -52, t)
      const shoulder = at(hip, lean, TORSO)
      const hand = mixPt([23.2, 40.2], [27.9, 41.4], t)
      return {
        mat: [7, 33],
        far: [
          [hip, [20.8, 41], [28.6, 42.8], [29.4, 39.7]],
          arm(shoulder, [hand[0] + 1.2, hand[1] - 0.5], -1),
        ],
        body: [
          [hip, shoulder],
          [hip, [19.8, 41.4], [27.6, 43.2], [28.4, 40.1]],
          arm(shoulder, hand, -1),
        ],
        // Der Kopf bleibt in der Linie des Rückens und frei über dem Arm.
        head: at(shoulder, lean + 2, NECK),
      }
    },
  },
  'dehnen-gesaess': {
    // 0 = Beine locker angestellt. 1 = beide Beine zur Brust gezogen.
    still: 1,
    stretch: 'hold',
    pose: (t) => {
      const shoulder: Pt = [12, 43.2]
      const hip: Pt = [23, 43.2]
      // Das vordere Bein wird herangezogen. Der Knöchel des anderen liegt quer auf seinem Oberschenkel.
      const knee = at(hip, mix(-96, -122, t), THIGH)
      const ankle = at(knee, mix(8, -10, t), SHIN)
      const rest = toward(knee, hip, 1.7)
      const crossAnkle: Pt = [rest[0] - 1.3, rest[1] - 0.3]
      const crossKnee = at(hip, mix(-34, -50, t), mix(6.9, 5.6, t))
      return {
        mat: [3, 34],
        far: [[hip, crossKnee, crossAnkle, [crossAnkle[0] - 1.5, crossAnkle[1] - 1.7]]],
        body: [
          [shoulder, hip],
          [hip, knee, ankle, at(ankle, -85, FOOT)],
          arm(shoulder, toward(knee, ankle, 1.6), -1),
        ],
        head: [8.1, 42.4],
      }
    },
  },
  'dehnen-brust': {
    // Von vorn. 0 = aufrecht neben dem Rahmen. 1 = vom Arm weggelehnt, die Brust öffnet sich.
    still: 1,
    stretch: 'hold',
    pose: (t) => {
      const neck: Pt = [mix(22.6, 19.6, t), mix(21.4, 21.8, t)]
      const hip: Pt = [mix(21.8, 20.4, t), 32.5]
      return {
        gear: [
          [
            [9.4, FLOOR],
            [9.4, 12.4],
            [29.8, 12.4],
            [29.8, FLOOR],
          ],
        ],
        body: [
          [neck, hip],
          // Der Unterarm liegt am Rahmen und bleibt dort, der Körper lehnt sich weg.
          [[28.2, 15.6], [27.6, 21.6], neck, [neck[0] - 2.6, 27.4], [neck[0] - 3.2, 33.3]],
          [[15.4, 44.4], [17.6, 44], hip, [24, 44], [26.2, 44.4]],
        ],
        head: [neck[0] - mix(0, 0.3, t), neck[1] - 3.9],
      }
    },
  },
}

const round = (n: number) => Math.round(n * 100) / 100

/** Rückt die Figur in die Mitte des Feldes, passt die Größe an und macht aus den Punkten fertige Formen. */
function prepare({ pose: raw, still, period, stretch, breath }: Entry): Figure {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let floor = true
  let mat: [number, number] | null = null
  const grow = (p: Pt, pad: number) => {
    minX = Math.min(minX, p[0] - pad)
    maxX = Math.max(maxX, p[0] + pad)
    minY = Math.min(minY, p[1] - pad)
    maxY = Math.max(maxY, p[1] + pad)
  }
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const pose = raw(t)
    if (pose.floor === false) floor = false
    if (pose.mat) mat = pose.mat
    for (const line of [...(pose.gear ?? []), ...(pose.load ?? []), ...(pose.far ?? []), ...pose.body]) {
      for (const p of line) grow(p, 0.8)
    }
    grow(pose.head, HEAD_R + 0.8)
    for (const dot of pose.dots ?? []) grow(dot.at, dot.r)
  }
  const floorLine: Pt[] = [
    [minX - 1, FLOOR],
    [maxX + 1, FLOOR],
  ]
  // Die Matte liegt knapp unter der Figur und ersetzt die Bodenlinie.
  const matRange = mat as [number, number] | null
  const matLine: Pt[] | null = matRange && [
    [matRange[0], FLOOR + 0.3],
    [matRange[1], FLOOR + 0.3],
  ]
  if (matLine) {
    minX = Math.min(minX, matRange![0] - 1.2)
    maxX = Math.max(maxX, matRange![1] + 1.2)
    maxY = Math.max(maxY, FLOOR + 1.3)
  } else if (floor) {
    minX -= 1
    maxX += 1
    maxY = Math.max(maxY, FLOOR + 0.5)
  }
  // Kleine Figuren etwas vergrößern, damit sie das Feld besser füllen.
  const height = stretch ? STRETCH_HEIGHT : 48
  const scale = Math.min(1.3, 45 / (maxX - minX), (height - 3) / (maxY - minY))
  const midX = (minX + maxX) / 2
  const midY = (minY + maxY) / 2
  const place = (p: Pt) =>
    `${round(24 + (p[0] - midX) * scale)},${round(height / 2 + (p[1] - midY) * scale)}`
  const line = (role: Shape['role'], points: Pt[]): Shape => ({
    role,
    points: points.map(place).join(' '),
  })
  const circle = (role: Shape['role'], c: Pt, r: number): Shape => ({
    role,
    cx: round(24 + (c[0] - midX) * scale),
    cy: round(height / 2 + (c[1] - midY) * scale),
    r: round(r * scale),
  })
  return {
    still,
    height,
    period,
    stretch,
    breath,
    shapes: (t) => {
      const pose = raw(t)
      return [
        ...(matLine ? [line('mat', matLine)] : floor ? [line('floor', floorLine)] : []),
        ...(pose.gear ?? []).map((l) => line('gear', l)),
        ...(pose.load ?? []).map((l) => line('load', l)),
        ...(pose.far ?? []).map((l) => line('far', l)),
        ...pose.body.map((l) => line('body', l)),
        circle('head', pose.head, HEAD_R),
        ...(pose.dots ?? []).map((d) => circle('dot', d.at, d.r)),
      ]
    },
  }
}

const prepared = new Map<string, Figure>()

/** Die Figur zu einer Übung. Eigene Übungen haben keine. */
export function figureFor(id: string): Figure | null {
  const raw = RAW[id]
  if (!raw) return null
  let figure = prepared.get(id)
  if (!figure) {
    figure = prepare(raw)
    prepared.set(id, figure)
  }
  return figure
}
