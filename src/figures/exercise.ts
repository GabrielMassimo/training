// Was eine Übung zur Zeichnung beiträgt. Die Übungen selbst stehen in upper.ts, lower.ts, neu-a.ts
// und neu-b.ts.

import type { Scene } from './scene'

export interface Exercise {
  /** Blickwinkel: [Drehung, Neigung von oben], siehe `viewFrom` in space.ts */
  view: [turn: number, rise: number]
  /** Stand der Bewegung für das Standbild: 0 = Anfang der Wiederholung, 1 = Umkehrpunkt */
  still: number
  /** Die Übung beginnt mit dem Absenken, zum Beispiel Kniebeugen. */
  lowerFirst?: boolean
  /**
   * Anderes Tempo als beim Heben und Ablassen: 'sway' geht gleichmäßig hin und her, 'hold' hält die
   * Stellung. Dann bewegt nur der Atem die Figur (`scene.breath`), t bleibt stehen.
   */
  pace?: 'sway' | 'hold'
  draw: (scene: Scene, t: number) => void
}
