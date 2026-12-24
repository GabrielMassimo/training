// Die Verzweigung unter dem Laub: An welchem Zweig ein neuer Zweig ansetzt. Sie steht ein für alle Mal fest und
// hängt nur an den Plätzen der Triebe in ihrer Wolke. Ein neuer Zweig sucht sich den nächsten älteren, der
// ungefähr in seine Richtung wächst, oder den Ast selbst. So wird aus Ast, Zweig und Zweiglein ein feines Geflecht.
// Aus dem Ast selbst kommen nur wenige: Die späteren gabeln sich erst oben am Laub, sonst stünden sie dort wie ein Zaun.

import { SHOOTS } from './plan.ts'

/** Platz eines Triebs in seiner Wolke, in Schritten: längs des Asts und quer dazu. Wie bei den Kernen einer Sonnenblume */
export function placeOf(limb: number, slot: number): [along: number, across: number] {
  const angle = slot * 2.39996 + limb * 1.9
  const far = Math.sqrt(slot)
  return [Math.cos(angle) * far * 1.2, Math.sin(angle) * far * 0.92]
}

export interface Twig {
  /** Der Trieb, an dessen Zweig er sitzt, ab 0. −1 = am Ast */
  from: number
  /** Wie weit außen er dort sitzt, 0 bis 1. Am Ast: wie weit vor dessen Ende, in Schritten */
  at: number
}

/** So weit außen setzt ein Zweig an einem älteren an, die späten noch näher am Laub. */
const FORK = 0.6
const LATE_FORK = 0.76
/** So viele Zweige kommen höchstens aus dem Ast selbst. */
const MOST_BARE = 4

export const TWIGS: Twig[] = (() => {
  // Je Ast alle Zweige, die es dort schon gibt: Anfang, Ende und wie viele Gabeln sie vom Ast entfernt sind
  const known: { shoot: number; ax: number; az: number; x: number; z: number; deep: number }[][] = []
  return SHOOTS.map(({ limb, slot }, shoot) => {
    const there = (known[limb] ??= [])
    const [x, z] = placeOf(limb, slot)
    if (slot === 0) return { from: -1, at: 0 }
    // Vom Ast geht er schräg nach vorn ab. In der Spitze sitzt er am Stamm, der dort nicht ganz in der Mitte steht.
    const base = limb === 0 ? 1.5 : Math.min(0, x - Math.abs(z) * 0.8)
    let best = { from: -1, at: Math.abs(base), ax: base, az: 0, deep: 0 }
    const bare = there.filter((t) => t.deep === 0).length
    const full = bare >= MOST_BARE
    let least = full ? Infinity : Math.hypot(x - base, z) * 1.05
    for (const t of there) {
      const fork = full ? LATE_FORK : FORK
      const ax = t.ax + (t.x - t.ax) * fork
      const az = t.az + (t.z - t.az) * fork
      const long = Math.hypot(x - ax, z - az)
      const same = ((t.x - t.ax) * (x - ax) + (t.z - t.az) * (z - az)) / (long * Math.hypot(t.x - t.ax, t.z - t.az) || 1)
      if (same < 0.45 && !full) continue
      const cost = long * (1.35 - 0.35 * same) + 0.12 * t.deep
      if (cost < least) {
        least = cost
        best = { from: t.shoot, at: fork, ax, az, deep: t.deep + 1 }
      }
    }
    there.push({ shoot, ax: best.ax, az: best.az, x, z, deep: best.deep })
    return { from: best.from, at: best.at }
  })
})()
