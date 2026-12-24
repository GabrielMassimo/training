// Geräte: Stangen, Scheiben, Hanteln, Polster, Seile, Rollen, Gewichtsblöcke.
//
// Jeder Baustein bekommt die Zeichnung (`scene`), die Ebene (`LAYER`) und seine Maße in
// Zentimetern. Mehrere davon zusammen ergeben eine Bank oder einen Kabelturm.

import type { ToneName } from './ink'
import { LAYER, type Scene } from './scene'
import { FORWARD, RIGHT, UP, across, cross, from, mix3, times, unit, type V3 } from './space'

/** Was hinten steht, bekommt eine feinere Kontur. So bleibt der Mensch im Vordergrund. */
const inkAt = (layer: number) => (layer <= LAYER.behind ? 0.62 : 0.88)

/** Irgendeine Richtung senkrecht zu axis */
const beside = (axis: V3): V3 => across(Math.abs(axis[1]) > 0.8 ? FORWARD : UP, axis)

/** Runde Stange oder Rohr von a nach b */
export function rod(scene: Scene, layer: number, a: V3, b: V3, r: number, tone: ToneName = 'steel', ink = inkAt(layer)) {
  const { pen } = scene
  scene.on(layer, () => {
    const n = 5
    pen.form([Array.from({ length: n }, (_, i) => pen.ball(mix3(a, b, i / (n - 1)), r))], { tone, ink })
  })
}

/** Rohr mit mehreren Ecken, zum Beispiel ein gebogener Griff */
export function pipe(scene: Scene, layer: number, points: V3[], r: number, tone: ToneName = 'steel', ink = inkAt(layer)) {
  const { pen } = scene
  scene.on(layer, () => {
    const chains = points.slice(1).map((p, i) => [0, 0.34, 0.67, 1].map((t) => pen.ball(mix3(points[i], p, t), r)))
    pen.form(chains, { tone, ink })
  })
}

/** Runde Scheibe oder Walze: Mitte, Achse, Halbmesser, Dicke */
export function drum(
  scene: Scene,
  layer: number,
  center: V3,
  axis: V3,
  r: number,
  thick: number,
  tone: ToneName = 'iron',
  rings: number[] = [],
) {
  const { pen } = scene
  scene.on(layer, () => {
    const n = unit(axis)
    const a = times(beside(n), r)
    const b = cross(n, a)
    const side = pen.faces(n) >= 0 ? 1 : -1
    const end = (s: number) => from(center, [n, (s * side * thick) / 2])
    pen.form([[pen.disc(end(-1), a, b), pen.disc(end(0), a, b), pen.disc(end(1), a, b)]], { tone, shade: 0.5, ink: inkAt(layer) })
    if (pen.small) return
    const line = tone === 'iron' || tone === 'ironFar' ? pen.tones.paper : pen.tones.ink
    pen.ring(end(1), times(a, 0.97), times(b, 0.97), 0.45, line, 0.35)
    for (const ring of rings) pen.ring(end(1), times(a, ring), times(b, ring), 0.45, line, 0.4)
  })
}

/** Polsterrolle, die an Beinen oder Rücken anliegt */
export const roller = (scene: Scene, layer: number, center: V3, half: number, r = 5, axis: V3 = RIGHT) =>
  drum(scene, layer, center, axis, r, half * 2, 'pad', [0.3])

/** Kasten mit den halben Kantenlängen entlang der drei Achsen */
export function block(
  scene: Scene,
  layer: number,
  center: V3,
  half: [V3, V3, V3],
  round: number,
  tone: ToneName,
  ink = inkAt(layer) * 1.1,
) {
  const { pen } = scene
  scene.on(layer, () => {
    // Die Rundung kommt beim Zeichnen außen dazu, deshalb ist der Kern kleiner.
    const core = half.map((h) => {
      const len = Math.hypot(...h)
      return times(h, Math.max(0.05, len - round) / len)
    })
    const corner = (i: number, j: number, k: number) => from(center, [core[0], i], [core[1], j], [core[2], k])
    const corners: V3[] = []
    for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) corners.push(corner(i, j, k))
    const faces = [0, 1, 2].flatMap((n) =>
      [-1, 1].map((side) => {
        const at = (a: number, b: number) => {
          const c = [0, 0, 0]
          c[n] = side
          c[(n + 1) % 3] = a
          c[(n + 2) % 3] = b
          return corner(c[0], c[1], c[2])
        }
        return { normal: times(unit(half[n]), side), corners: [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)] }
      }),
    )
    pen.solid(corners, faces, round, tone, ink)
  })
}

/** Polster: along = Richtung und halbe Länge, normal = wohin es zeigt */
export function pad(scene: Scene, layer: number, center: V3, along: V3, normal: V3, wide = 15, thick = 3.5) {
  const n = across(normal, unit(along))
  const side = cross(unit(along), n)
  block(scene, layer, center, [along, times(n, thick), times(side, wide)], 2, 'pad')
}

/** Langhantel: Mitte, halbe Länge, Halbmesser der Scheiben von innen nach außen */
export function barbell(
  scene: Scene,
  layer: number,
  center: V3,
  { half = 88, inner = 62, plates = [22], farLayer = layer }: { half?: number; inner?: number; plates?: number[]; farLayer?: number } = {},
) {
  const nearSide = scene.pen.faces(RIGHT) >= 0 ? 1 : -1
  const disc = (side: number) => {
    const order = side === nearSide ? plates.map((r, i) => [r, i]) : plates.map((r, i) => [r, i]).reverse()
    for (const [r, i] of order) {
      drum(scene, side === nearSide ? layer : farLayer, from(center, [RIGHT, side * (inner + 2.5 + i * 5.5)]), RIGHT, r, 4.6, 'iron', [
        0.72, 0.22,
      ])
    }
  }
  // Von hinten nach vorn: So schaut kein Stück der Stange durch eine Scheibe.
  const sleeve = (on: number, side: number) =>
    rod(scene, on, from(center, [RIGHT, side * (inner + 1 + plates.length * 5.5)]), from(center, [RIGHT, side * half]), 2.2)
  sleeve(farLayer, -nearSide)
  disc(-nearSide)
  rod(scene, Math.min(layer, farLayer), from(center, [RIGHT, -nearSide * (inner + 4)]), from(center, [RIGHT, nearSide * (inner + 1)]), 1.5, 'steel')
  disc(nearSide)
  sleeve(layer, nearSide)
}

/** Kurzhantel in der Faust. layer: Arm + LAYER.held, das vordere Ende liegt von selbst über der Hand. */
export function dumbbell(scene: Scene, layer: number, center: V3, axis: V3 = RIGHT, r = 7) {
  const n = unit(axis)
  const near = scene.pen.faces(n) >= 0 ? 1 : -1
  drum(scene, layer, from(center, [n, -near * 10.5]), n, r, 9, 'iron', [0.55])
  rod(scene, layer, from(center, [n, -8]), from(center, [n, 8]), 1.6)
  drum(scene, layer + LAYER.hand - LAYER.held + 1, from(center, [n, near * 10.5]), n, r, 9, 'iron', [0.55])
}

/** Seil von Punkt zu Punkt */
export function cable(scene: Scene, layer: number, ...points: V3[]) {
  const { pen } = scene
  scene.on(layer, () => {
    for (let i = 1; i < points.length; i += 1) pen.line([points[i - 1], points[i]], pen.small ? 0.7 : 0.85, pen.tones.ink, 0.85)
  })
}

/** Umlenkrolle */
export const pulley = (scene: Scene, layer: number, center: V3, axis: V3 = RIGHT, r = 5) =>
  drum(scene, layer, center, axis, r, 2.5, 'steel', [0.6, 0.15])

/**
 * Gewichtsblock mit zwei Führungsstangen. foot: Mitte am Boden, lift: So hoch hebt das Seil den
 * oberen Teil gerade.
 */
export function stack(scene: Scene, layer: number, foot: V3, lift: number, { tall = 150, wide = 9, deep = 13, picked = 4 } = {}) {
  const plates = 8
  const h = 5
  for (const z of [-deep * 0.55, deep * 0.55]) {
    rod(scene, layer, from(foot, [UP, 4], [RIGHT, z]), from(foot, [UP, tall], [RIGHT, z]), 0.9, 'steelFar', 0.5)
  }
  for (let i = 0; i < plates; i += 1) {
    const up = i >= plates - picked ? lift : 0
    const y = 8 + h * (i + 0.5) + up
    block(scene, layer, from(foot, [UP, y]), [[wide, 0, 0], [0, h / 2 - 0.35, 0], [0, 0, deep]], 0.3, 'iron', 0.35)
  }
  // Daran hängt der gehobene Teil
  cable(scene, layer, from(foot, [UP, 8 + h * plates + lift]), from(foot, [UP, tall]))
}

/** Standfuß: Querrohr am Boden */
export const foot = (scene: Scene, layer: number, x: number, half = 20, z = 0) =>
  rod(scene, layer, [x, 2.4, z - half], [x, 2.4, z + half], 2.2)

/** Flache Bank: Mitte der Liegefläche, halbe Länge */
export function bench(scene: Scene, layer: number, x0: number, x1: number, top: number, wide = 14) {
  const l = x0 + (x1 - x0) * 0.16
  const r = x0 + (x1 - x0) * 0.86
  foot(scene, layer, l, 17)
  foot(scene, layer, r, 17)
  rod(scene, layer, [l, 3, 0], [l, top - 9, 0], 2.4)
  rod(scene, layer, [r, 3, 0], [r, top - 9, 0], 2.4)
  rod(scene, layer, [l - 4, top - 9, 0], [r + 4, top - 9, 0], 2.6)
  pad(scene, layer, [(x0 + x1) / 2, top - 3.5, 0], [(x1 - x0) / 2, 0, 0], UP, wide)
}

/** Sitz mit Fuß, die Sitzfläche liegt auf Höhe top */
export function seat(scene: Scene, layer: number, x0: number, x1: number, top: number, wide = 17) {
  const mid = (x0 + x1) / 2
  foot(scene, layer, mid - 12, 16)
  foot(scene, layer, mid + 12, 16)
  rod(scene, layer, [mid - 14, 2.4, 0], [mid + 14, 2.4, 0], 2.2)
  rod(scene, layer, [mid, 3, 0], [mid, top - 6, 0], 2.8)
  pad(scene, layer, [mid, top - 3.5, 0], [(x1 - x0) / 2, 0, 0], UP, wide)
}

/** Schatten unter der Figur */
export const ground = (scene: Scene, x: number, wide: number, deep = 20, alpha = 0.4, z = 0) =>
  scene.on(LAYER.floor, () => scene.pen.shadow([x, 0, z], wide, deep, alpha))

/**
 * Kabelturm: Säule mit Gewichtsblock, Ausleger und Umlenkrolle. x: Platz der Säule, from: Punkt,
 * an dem das Seil die Rolle verlässt, to: wo es am Griff endet, lift: So hoch ist das Gewicht gerade.
 */
export function tower(
  scene: Scene,
  x: number,
  { high, from: roll, to, lift, picked = 4 }: { high: number; from: V3; to: V3; lift: number; picked?: number },
) {
  const layer = LAYER.back
  foot(scene, layer, x, 22)
  foot(scene, layer, x + 24, 22)
  rod(scene, layer, [x, 3, 0], [x + 24, 3, 0], 2.2)
  // Weit genug hinter der Säule, sonst schaut dort seine hintere Kante hervor.
  stack(scene, layer, [x + 16.5, 0, 0], lift, { tall: high - 2, picked })
  rod(scene, layer, [x, 3, 0], [x, high, 0], 2.6)
  rod(scene, layer, [x - 1, high, 0], [x + 24, high, 0], 2.6)
  if (roll[1] > high - 14) rod(scene, layer, [roll[0] + 4, high, 0], [x, high, 0], 2.4)
  else rod(scene, layer, [roll[0] + 2, roll[1] - 1, 0], [x, roll[1] - 1, 0], 2)
  pulley(scene, layer, [roll[0] + 5, roll[1], 0])
  cable(scene, LAYER.farArm + 1, to, roll)
}
