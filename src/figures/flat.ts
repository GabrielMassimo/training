// Rechnen in der Ebene. Das nutzen die gezeichneten Körper beim Dehnen (src/stretchFigures.ts).

export type Pt = [number, number]

const RAD = Math.PI / 180

/** Punkt in der Entfernung len von p. 0 Grad zeigt nach rechts, 90 Grad nach unten. */
export const at = (p: Pt, deg: number, len: number): Pt => [
  p[0] + len * Math.cos(deg * RAD),
  p[1] + len * Math.sin(deg * RAD),
]

export const mix = (a: number, b: number, t: number) => a + (b - a) * t

export const mixPt = (a: Pt, b: Pt, t: number): Pt => [mix(a[0], b[0], t), mix(a[1], b[1], t)]

/**
 * Zwei Glieder von a nach b mit einem Gelenk dazwischen. side legt fest, auf welche
 * Seite das Gelenk ausweicht. Liegt b zu weit weg, endet das Glied gestreckt davor.
 */
export function limb(a: Pt, b: Pt, l1: number, l2: number, side: 1 | -1): Pt[] {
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
