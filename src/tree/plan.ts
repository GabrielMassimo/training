// Der Bauplan des Baums: ein Bonsai im frei aufrechten Stil (Moyogi). Der Stamm schwingt in einem S nach
// oben, die Äste sitzen außen an den Biegungen, unten lang, nach oben kürzer. Hier stehen nur feste
// Zahlen, die Form dazu rechnet src/tree/grow.ts aus.
//
// Jedes Training ist ein Trieb. Welcher Trieb an welchem Ast wächst, hängt allein von seiner Nummer ab.
// Deshalb ordnet sich nie etwas um, wenn ein weiterer dazukommt.

export interface Limb {
  /** An welchem Ast er sitzt (Platz in LIMBS). 0 = am Stamm */
  from: number
  /** Wie weit oben am Stamm oder wie weit außen am Ast, 0 bis 1 */
  at: number
  /** Richtung von oben gesehen in Grad: 0 = rechts, 90 = nach vorn, 180 = links */
  turn: number
  /** Länge, wenn er ausgewachsen ist, im Verhältnis zur Höhe des Stamms */
  reach: number
  /** Wie steil er im Alter noch steht, in Grad. Jung stehen alle Äste steil. */
  rise: number
  /** Mit diesem Training kommt er dazu. */
  birth: number
  /** Wie viele Triebe er im Verhältnis zu den anderen bekommt */
  share: number
}

/** Der erste Eintrag ist der Stamm selbst. Seine Triebe bilden die Spitze. */
export const LIMBS: Limb[] = [
  { from: 0, at: 1, turn: 80, reach: 1, rise: 90, birth: 1, share: 1.15 },
  { from: 0, at: 0.56, turn: 174, reach: 0.46, rise: 4, birth: 2, share: 1.2 },
  { from: 0, at: 0.37, turn: 8, reach: 0.47, rise: 1, birth: 3, share: 1.35 },
  { from: 0, at: 0.76, turn: -14, reach: 0.36, rise: 10, birth: 4, share: 0.95 },
  { from: 0, at: 0.48, turn: -112, reach: 0.34, rise: 8, birth: 5, share: 0.8 },
  { from: 0, at: 0.7, turn: 152, reach: 0.33, rise: 12, birth: 6, share: 0.8 },
  { from: 0, at: 0.88, turn: 202, reach: 0.22, rise: 20, birth: 7, share: 0.7 },
  { from: 0, at: 0.64, turn: 46, reach: 0.27, rise: 9, birth: 8, share: 0.7 },
  { from: 0, at: 0.83, turn: 96, reach: 0.17, rise: 18, birth: 10, share: 0.6 },
  { from: 2, at: 0.42, turn: -46, reach: 0.25, rise: 8, birth: 13, share: 0.95 },
  { from: 1, at: 0.45, turn: 122, reach: 0.2, rise: 3, birth: 16, share: 0.85 },
  { from: 0, at: 0.93, turn: 30, reach: 0.16, rise: 28, birth: 19, share: 0.6 },
  { from: 2, at: 0.5, turn: 58, reach: 0.21, rise: 1, birth: 23, share: 0.95 },
  { from: 1, at: 0.62, turn: 224, reach: 0.23, rise: 8, birth: 28, share: 0.8 },
  { from: 0, at: 0.42, turn: 190, reach: 0.44, rise: -3, birth: 34, share: 1.05 },
  { from: 3, at: 0.5, turn: 38, reach: 0.18, rise: 9, birth: 41, share: 0.7 },
  { from: 4, at: 0.5, turn: -58, reach: 0.23, rise: 8, birth: 49, share: 0.7 },
  { from: 0, at: 0.73, turn: -84, reach: 0.27, rise: 13, birth: 58, share: 0.7 },
  { from: 2, at: 0.86, turn: -16, reach: 0.24, rise: -3, birth: 68, share: 0.9 },
  { from: 1, at: 0.86, turn: 188, reach: 0.22, rise: 0, birth: 80, share: 0.9 },
  { from: 5, at: 0.6, turn: 192, reach: 0.18, rise: 10, birth: 94, share: 0.6 },
  { from: 14, at: 0.6, turn: 148, reach: 0.2, rise: 0, birth: 110, share: 0.7 },
  { from: 3, at: 0.8, turn: -32, reach: 0.18, rise: 7, birth: 128, share: 0.6 },
  { from: 0, at: 0.31, turn: -36, reach: 0.34, rise: -3, birth: 148, share: 0.7 },
  { from: 12, at: 0.6, turn: 26, reach: 0.18, rise: 0, birth: 170, share: 0.7 },
  { from: 4, at: 0.8, turn: -132, reach: 0.18, rise: 6, birth: 195, share: 0.6 },
  { from: 9, at: 0.7, turn: -18, reach: 0.18, rise: 2, birth: 225, share: 0.6 },
  { from: 14, at: 0.9, turn: 204, reach: 0.18, rise: 0, birth: 260, share: 0.6 },
]

/** So viele Triebe werden höchstens gezeichnet. Das sind bei drei Trainings in der Woche über sechs Jahre. */
export const MOST_SHOOTS = 1000
export const MOST_BLOSSOMS = 400

/** Zufall mit festem Anfang, 0 bis 1: Gleiche Zahlen geben immer das gleiche Ergebnis. */
export function dice(a: number, b = 0) {
  let v = (Math.imul(a + 1, 0x9e3779b1) + Math.imul(b + 1, 0x85ebca77)) >>> 0
  v = Math.imul(v ^ (v >>> 16), 0x7feb352d) >>> 0
  v = Math.imul(v ^ (v >>> 15), 0x846ca68b) >>> 0
  return ((v ^ (v >>> 16)) >>> 0) / 2 ** 32
}

export interface Shoot {
  limb: number
  /** Der wievielte Trieb an diesem Ast, ab 0. Die ersten sitzen in der Mitte, spätere außen herum. */
  slot: number
}

/**
 * Verteilt die Triebe auf die Äste: Ein neuer Ast beginnt mit dem Trieb, zu dem er gehört. Alle anderen
 * Triebe bekommt der Ast, dem im Verhältnis zu seinem Anteil am meisten fehlt.
 */
export const SHOOTS: Shoot[] = (() => {
  const count = LIMBS.map(() => 0)
  return Array.from({ length: MOST_SHOOTS }, (_, i) => {
    const number = i + 1
    let limb = LIMBS.findIndex((l) => l.birth === number)
    if (limb < 0) {
      let most = -1
      LIMBS.forEach((l, k) => {
        const need = l.birth < number ? l.share / (count[k] + 0.5) : 0
        if (need > most) {
          most = need
          limb = k
        }
      })
    }
    return { limb, slot: count[limb]++ }
  })
})()

export interface BlossomSpot {
  /** An welchem Trieb sie sitzt */
  shoot: number
  /** Nach welcher Seite sie zeigt, in Grad (90 = nach vorn) */
  turn: number
  /** Wie weit oben auf dem Büschel sie sitzt, 0 = an der Seite, 1 = oben */
  lift: number
}

/** Je Blüte der beste von 36 Vorschlägen, einmal ausgerechnet: gut zu sehen, zu zweit oder zu dritt beisammen */
const CHOSEN =
  '0801zd2vfdph13y1qj6j2dbu9ob4b635vlka8fkmx7j2ib7uchj7oy34ouau9iaiuf2zd6dhufhhp68nj8ih52fb7u8fi5o7f8i9' +
  'cp1ed08u803gxlq69paue8nfih1ufho552xjgj883meihu98o2o7fv8tl1l8bhudsguc2f541kl90dboqlf2c133nt6nmwmdy25b' +
  '6p1m2y6spwcojgf543o48vmqaos5cakw9i97vv22bph2uy908ferncuxkha7fvjd5shuj7f9jbqnc209w09oaephyltlbug6g23i' +
  'wau4eiasdaes9553zd8j1ox9o9du925p8rp68mw7db69oia7dbaokfeu5uhu6ogolhabu22th6oh6ots6ul3gai00ou2bn9o2bpo'

/**
 * Ein Vorschlag für den Platz einer Blüte. Sie sitzt an einem Trieb, den es schon gibt, wenn sie dazukommt,
 * deshalb wechselt sie ihren Platz nicht. Die ersten Triebe bekommen je eine, danach treffen die hohen
 * Nummern einen Trieb, der schon eine Blüte trägt. Nach vielen Trainings sind es mehr Triebe als Blüten,
 * dann dürfen sie auch weiter außen sitzen.
 */
export function blossomAt(i: number, choice: number, earlier: BlossomSpot[]): BlossomSpot {
  const near = earlier[i - 1 - (choice % 6)]
  const most = Math.min(MOST_SHOOTS, i + 1 + 0.9 * Math.max(0, i - 30))
  const shoot = i < 5 ? i + 1 : choice >= 18 && near ? near.shoot : 1 + Math.floor(dice(i, 72 + choice * 8) * most)
  return { shoot, turn: 90 + (dice(i, 73 + choice * 8) - 0.5) * 170, lift: dice(i, 74 + choice * 8) }
}

export const BLOSSOMS: BlossomSpot[] = []
for (let i = 0; i < MOST_BLOSSOMS; i++) BLOSSOMS.push(blossomAt(i, parseInt(CHOSEN[i] ?? '0', 36), BLOSSOMS))
