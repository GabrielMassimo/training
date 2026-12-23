// Sammelt alles, was zu einem Bild gehört, und zeichnet es von hinten nach vorn.

import type { Glow } from './body'
import type { Pen } from './ink'

/**
 * Ebenen, die kleinste liegt ganz hinten. Der Mensch verteilt sich von selbst darauf, Geräte
 * bekommen ihre Ebene beim Zeichnen dazu. Eine Hand liegt immer LAYER.hand über ihrem Arm, dazwischen
 * ist Platz für Stange oder Hantel (`LAYER.held` über dem Arm).
 */
export const LAYER = {
  floor: 0,
  back: 10,
  farArm: 20,
  farLeg: 30,
  behind: 36,
  hips: 40,
  torso: 42,
  head: 46,
  nearLeg: 50,
  /** T-Shirt über der Hose. Liegen die Oberschenkel vor dem Bauch (`lap`), gelten torso und head. */
  shirt: 56,
  front: 60,
  nearArm: 70,
  held: 3,
  hand: 5,
  over: 90,
} as const

export class Scene {
  private readonly parts: { layer: number; draw: () => void }[] = []

  constructor(
    readonly pen: Pen,
    readonly glow: Glow,
    /** Brustkorb: 0 = ausgeatmet, 1 = eingeatmet */
    readonly breath: number,
  ) {}

  on(layer: number, draw: () => void) {
    this.parts.push({ layer, draw })
  }

  draw() {
    // Array.sort hält die Reihenfolge gleicher Ebenen.
    this.parts.sort((a, b) => a.layer - b.layer)
    for (const part of this.parts) part.draw()
  }
}
