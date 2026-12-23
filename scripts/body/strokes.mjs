// Die Linien, die der Stift an festen Stellen der stehenden Figur zieht: Brustbein, Rippenbogen,
// Bauchmuskeln, Schulterblatt, Wirbelsäule, Knie, Falten der Hose. Eine Linie ist so beschrieben, wie
// man sie sieht: aus welcher Richtung (Grad um die Figur herum) und durch welche Punkte im Bild
// (nach rechts, nach oben, in Metern). Das Bauskript legt sie auf die Oberfläche.

import { HEM, WAIST } from './figure.mjs'

/**
 * `width` in CSS-Pixeln, `press` = Druck des Stifts von 0 bis 1. `taper` = an welchen Enden die Linie
 * ausläuft: 1 am Anfang, 2 am Ende, 3 an beiden. `both` = auch gespiegelt auf der anderen Seite.
 */
const line = (from, points, width, press, extra = {}) => ({ from, points, width, press, both: true, taper: 3, on: 'haut', ...extra })
const FRONT = 0
const BACK = 180
/** Von hinten liegt seine linke Seite im Bild links: So lassen sich trotzdem die Maße der linken Hälfte angeben. */
const back = (points, width, press, extra) => line(BACK, points.map(([x, y]) => [-x, y]), width, press, extra)
const front = (points, width, press, extra) => line(FRONT, points, width, press, extra)
const middle = { both: false }
const cloth = { on: 'hose' }

export const LINES = [
  // Unterkiefer: Ohne ihn liefe das Gesicht in den Hals
  front([[0.0, 1.5513], [0.0189, 1.5555], [0.0406, 1.5796], [0.0575, 1.6084], [0.0623, 1.6329]], 0.85, 0.6, { taper: 2 }),
  // Ohrmuschel
  line(90, [[0.0023, 1.664], [-0.0071, 1.6555], [-0.0048, 1.6423], [0.0028, 1.6329]], 0.6, 0.45),
  // Hals und Schlüsselbein
  front([[0.046, 1.535], [0.03, 1.497], [0.014, 1.466]], 0.75, 0.5),
  front([[0.012, 1.46], [0.045, 1.4575], [0.085, 1.4635], [0.125, 1.474]], 0.8, 0.6),
  // Brust
  front([[0.0, 1.43], [0.002, 1.37], [0.0, 1.305]], 0.7, 0.45, middle),
  front([[0.018, 1.306], [0.05, 1.294], [0.09, 1.2935], [0.125, 1.309], [0.146, 1.34]], 1.05, 0.85),
  front([[0.108, 1.444], [0.133, 1.415], [0.15, 1.375], [0.155, 1.345]], 0.8, 0.55),
  // Rippenbogen und Bauch
  front([[0.042, 1.268], [0.07, 1.238], [0.09, 1.202]], 0.7, 0.34),
  front([[0.0, 1.272], [-0.001, 1.2], [0.0, 1.118]], 0.75, 0.55, middle),
  front([[0.008, 1.218], [0.03, 1.2155], [0.055, 1.2215]], 0.7, 0.5),
  front([[0.008, 1.166], [0.03, 1.1635], [0.056, 1.168]], 0.7, 0.5),
  front([[0.01, 1.112], [0.03, 1.1105], [0.05, 1.115]], 0.6, 0.32),
  front([[0.0635, 1.205], [0.0675, 1.175], [0.0665, 1.145]], 0.65, 0.34),
  front([[0.066, 1.115], [0.0635, 1.075], [0.05, 1.034]], 0.65, 0.34),
  front([[-0.007, 1.103], [0, 1.0975], [0.007, 1.103]], 0.8, 0.75, middle),
  // Zacken an den Rippen
  front([[0.134, 1.272], [0.121, 1.262], [0.112, 1.262]], 0.65, 0.45),
  front([[0.13, 1.238], [0.117, 1.228], [0.107, 1.228]], 0.65, 0.42),
  // Oberschenkel und Knie
  front([[0.133, 0.7], [0.129, 0.63], [0.12, 0.565]], 0.7, 0.4),
  front([[0.09, 0.66], [0.091, 0.6], [0.0955, 0.553]], 0.7, 0.4),
  front([[0.058, 0.56], [0.068, 0.533], [0.083, 0.521]], 0.75, 0.5),
  front([[0.083, 0.512], [0.088, 0.53], [0.105, 0.5365], [0.121, 0.53], [0.128, 0.513]], 0.75, 0.5),
  front([[0.09, 0.486], [0.106, 0.4765], [0.122, 0.486]], 0.75, 0.55),
  front([[0.094, 0.43], [0.0935, 0.32], [0.1, 0.19]], 0.7, 0.36),
  // Rücken: Wirbelsäule, Schulterblatt, Latissimus
  back([[0.0, 1.455], [0.001, 1.33], [0.0, 1.18], [0.0, 1.035]], 0.75, 0.5, middle),
  back([[0.064, 1.405], [0.058, 1.365], [0.068, 1.325], [0.092, 1.302]], 0.8, 0.5),
  back([[0.075, 1.4235], [0.115, 1.43], [0.155, 1.444]], 0.75, 0.45),
  back([[0.1, 1.355], [0.128, 1.363], [0.158, 1.383]], 0.7, 0.42),
  back([[0.128, 1.19], [0.102, 1.13], [0.07, 1.085]], 0.75, 0.45),
  back([[0.056, 1.2], [0.06, 1.14], [0.058, 1.075]], 0.7, 0.4),
  // Beine hinten
  back([[0.104, 0.69], [0.105, 0.63], [0.106, 0.57]], 0.7, 0.34),
  back([[0.08, 0.489], [0.105, 0.4825], [0.131, 0.489]], 0.75, 0.5),
  back([[0.107, 0.405], [0.106, 0.365], [0.104, 0.32]], 0.7, 0.34),
  back([[0.058, 0.33], [0.074, 0.297], [0.093, 0.288], [0.104, 0.315]], 0.75, 0.38),
  back([[0.153, 0.352], [0.139, 0.318], [0.121, 0.306], [0.109, 0.325]], 0.75, 0.36),
  back([[0.1, 0.2], [0.103, 0.13], [0.1015, 0.09]], 0.65, 0.35),
  // Hose: Bund, Schritt, Falten, Naht am Saum
  front([[0.0, 0.972], [0.001, 0.94], [-0.001, 0.91]], 0.65, 0.32, { ...middle, ...cloth, taper: 2 }),
  front([[0.15, 0.93], [0.13, 0.905], [0.105, 0.893]], 0.8, 0.5, { ...cloth, taper: 2 }),
  front([[0.158, 0.8], [0.15, 0.775], [0.146, 0.75]], 0.75, 0.42, { ...cloth, taper: 1 }),
  front([[0.082, 0.795], [0.079, 0.77], [0.08, 0.748]], 0.75, 0.4, { ...cloth, taper: 1 }),
  back([[0.0, 0.965], [0.0, 0.91], [0.0, 0.862]], 0.85, 0.6, { ...middle, ...cloth, taper: 1 }),
  back([[0.02, 0.852], [0.05, 0.838], [0.09, 0.8405], [0.122, 0.858]], 0.9, 0.62, { ...cloth, taper: 2 }),
  back([[0.028, 0.826], [0.052, 0.812], [0.08, 0.812]], 0.75, 0.42, { ...cloth, taper: 2 }),
  back([[0.128, 0.79], [0.124, 0.768], [0.126, 0.748]], 0.75, 0.38, { ...cloth, taper: 1 }),
  line(90, [[0.012, 0.985], [0.01, 0.9], [0.008, 0.752]], 0.65, 0.38, cloth),
]

/** Linien rings um den Körper: der Bund und die Naht am Saum der Hose. Mitte (x, z), Höhe, dazu Länge */
export const RINGS = [
  { at: [0, 0.004], radius: [0.17, 0.12], y: WAIST - 0.024, slope: 0.12, width: 0.8, press: 0.6, both: true, half: true, on: 'hose', taper: 0 },
  { at: [0.109, 0.002], radius: [0.1, 0.1], y: HEM + 0.013, slope: 0, width: 0.65, press: 0.42, both: true, half: false, on: 'hose', taper: 0 },
]
