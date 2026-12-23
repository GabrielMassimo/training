// Punkte im Raum und der Blick darauf.
//
// Die Figuren zu den Übungen sind flache Zeichnungen. Gerechnet wird trotzdem räumlich: Nur so
// greifen beide Hände dieselbe Stange, und Arme, Beine und Geräte passen in jedem Blickwinkel
// zusammen. Maße in Zentimetern, der Mensch ist 180 groß.
//
// x zeigt nach vorn (dorthin schaut die Figur), y nach oben, der Boden liegt bei 0. z zeigt zur
// rechten Seite der Figur.

export type V3 = readonly [number, number, number]

/** Punkt auf dem Blatt, y wächst nach unten */
export interface Spot {
  x: number
  y: number
}

const RAD = Math.PI / 180
export const sin = (deg: number) => Math.sin(deg * RAD)
export const cos = (deg: number) => Math.cos(deg * RAD)

export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const clamp = (n: number, low = 0, high = 1) => Math.min(high, Math.max(low, n))
/** Weicher Übergang von 0 auf 1, während n von low nach high wandert */
export const ease = (low: number, high: number, n: number) => {
  const s = clamp((n - low) / (high - low))
  return s * s * (3 - 2 * s)
}

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const times = (a: V3, n: number): V3 => [a[0] * n, a[1] * n, a[2] * n]
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const length = (a: V3) => Math.hypot(a[0], a[1], a[2])
export const unit = (a: V3): V3 => times(a, 1 / (length(a) || 1))
export const mix3 = (a: V3, b: V3, t: number): V3 => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
]
/** Von p aus: n1 weit in Richtung v1, n2 weit in Richtung v2 und so fort */
export const from = (p: V3, ...steps: [V3, number][]): V3 =>
  steps.reduce<V3>((at, [v, n]) => add(at, times(v, n)), p)
/** Der Teil von v, der senkrecht auf der Richtung u steht, mit Länge 1 */
export const across = (v: V3, u: V3): V3 => unit(sub(v, times(u, dot(v, u))))

export const FORWARD: V3 = [1, 0, 0]
export const UP: V3 = [0, 1, 0]
export const RIGHT: V3 = [0, 0, 1]

/** Richtung in der Seitenansicht: 0 Grad = nach vorn, 90 = nach oben, 180 = nach hinten */
export const toward = (deg: number): V3 => [cos(deg), sin(deg), 0]

/** Punkt in der Entfernung len von p, in der Seitenansicht */
export const at = (p: V3, deg: number, len: number): V3 => from(p, [toward(deg), len])

/** Derselbe Punkt auf der anderen Körperseite */
export const mirror = (p: V3): V3 => [p[0], p[1], -p[2]]

export interface View {
  /** Dorthin sitzt der Betrachter. */
  eye: V3
  flat: (p: V3) => Spot
}

/**
 * Der Blickwinkel. turn: 0 = genau von der Seite (die Figur schaut nach rechts), 90 = von vorn,
 * −90 = von hinten, 180 = von der anderen Seite. rise: so viele Grad von oben.
 */
export function viewFrom(turn: number, rise: number): View {
  const right: V3 = [cos(turn), 0, -sin(turn)]
  const up: V3 = [-sin(rise) * sin(turn), cos(rise), -sin(rise) * cos(turn)]
  return {
    eye: [cos(rise) * sin(turn), sin(rise), cos(rise) * cos(turn)],
    flat: (p) => ({ x: dot(p, right), y: -dot(p, up) }),
  }
}

/** Zwei Glieder mit einem Gelenk dazwischen, das in Richtung bend ausweicht */
export interface Bend {
  joint: V3
  end: V3
  /** Die Achse, um die sich das Gelenk dreht */
  axis: V3
}

/** Liegt b zu weit weg, endet das Glied gestreckt davor. */
export function bendTo(a: V3, b: V3, l1: number, l2: number, bend: V3): Bend {
  const span = sub(b, a)
  const u = unit(span)
  const d = clamp(length(span), Math.abs(l1 - l2) + 0.5, (l1 + l2) * 0.999)
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along))
  const side = across(bend, u)
  return { joint: from(a, [u, along], [side, out]), end: from(a, [u, d]), axis: cross(u, side) }
}
