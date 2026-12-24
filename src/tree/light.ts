// Das Licht auf dem Baum: seine Farben (aus src/walnut.css, --wn-tree-…) und woher es kommt. Es passt zu Sonne und
// Mond im Bild der Terrasse und dreht sich nicht mit dem Baum: Alle Richtungen gelten vom Betrachter aus.

import type { Vec } from '../body/math.ts'
import type { Daytime } from '../breathing.ts'

/** Woher das Licht kommt, je nach rechts, oben, vorn */
interface Lamp {
  /** Danach richten sich die Töne. Steht die Sonne hinten, kommt es hier etwas mehr von vorn, sonst wäre alles dunkel. */
  sun: Vec
  /** So fallen die Schatten. */
  beam: Vec
  /** Aus dieser Richtung leuchten die Kanten und wie sehr, 0 bis 1 */
  rim: Vec
  edge: number
  /** Wie viel Tau auf den Blättern liegt, wie dunkel es für Glühwürmchen ist, wie dunkel die Schatten auf dem Stein sind */
  dew: number
  dark: number
  shade: number
}

const LAMPS: Record<Daytime, Lamp> = {
  dawn: { sun: [0.74, 0.78, 0.3], beam: [0.84, 0.86, -0.2], rim: [0.86, 0.34, -0.38], edge: 1, dew: 1, dark: 0, shade: 0.62 },
  day: { sun: [-0.52, 1, 0.5], beam: [-0.74, 0.92, 0.34], rim: [-0.6, 0.75, 0.1], edge: 0, dew: 0, dark: 0, shade: 0.6 },
  night: { sun: [0.62, 0.95, 0.32], beam: [0.68, 1, -0.24], rim: [0.84, 0.44, -0.32], edge: 0.85, dew: 0, dark: 1, shade: 0.72 },
}

/** Farben, die es als Reihe gibt (`--wn-tree-leaf-1` …), und einzelne */
const ROWS = { bark: 3, dead: 2, leaf: 5, young: 5, copper: 3, pot: 3, glaze: 3, board: 3, moss: 3 }
const SINGLES = {
  paper: '--wn-cream',
  ink: '--wn-tree-line',
  snow: '--wn-tree-snow',
  frost: '--wn-tree-frost',
  snowShade: '--wn-tree-snow-shade',
  stem: '--wn-tree-stem',
  bloom: '--wn-tree-bloom',
  bloomDeep: '--wn-tree-bloom-deep',
  bloomCore: '--wn-tree-bloom-core',
  gold: '--wn-tree-gold',
  soil: '--wn-tree-soil',
  shade: '--wn-tree-shade',
  rim: '--wn-tree-rim',
  spark: '--wn-tree-spark',
}

export type Tones = Record<keyof typeof ROWS | keyof typeof SINGLES, number[]>
export interface Light {
  /** Farben, je drei Zahlen von 0 bis 1 */
  tones: Tones
  lamp: Lamp
}

const rgb = (text: string) => {
  const m = /^#([0-9a-f]{6})$/i.exec(text.trim())
  const n = m ? parseInt(m[1], 16) : 0x888888
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

/** Das Licht zu dieser Tageszeit, die Farben so, wie sie an diesem Element gelten */
export function lightAt(element: Element, daytime: Daytime): Light {
  const style = getComputedStyle(element)
  const tones = {} as Tones
  for (const [name, count] of Object.entries(ROWS))
    tones[name as keyof Tones] = Array.from({ length: count }, (_, i) => rgb(style.getPropertyValue(`--wn-tree-${name}-${i + 1}`))).flat()
  for (const [name, variable] of Object.entries(SINGLES)) tones[name as keyof Tones] = rgb(style.getPropertyValue(variable))
  return { tones, lamp: LAMPS[daytime] }
}

const between = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t)

/** Das Licht auf dem Weg von einem zum anderen, `t` von 0 bis 1 */
export function mixLight(a: Light, b: Light, t: number): Light {
  if (t >= 1) return b
  const tones = {} as Tones
  for (const name of Object.keys(b.tones) as (keyof Tones)[]) tones[name] = between(a.tones[name], b.tones[name], t)
  const lamp = {} as Record<string, number | number[]>
  for (const name of Object.keys(b.lamp) as (keyof Lamp)[]) {
    const [from, to] = [a.lamp[name], b.lamp[name]]
    lamp[name] = typeof from === 'number' ? from + ((to as number) - from) * t : between(from, to as number[], t)
  }
  return { tones, lamp: lamp as unknown as Lamp }
}
