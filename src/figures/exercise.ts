// Was eine Übung zur Zeichnung beiträgt. Die Übungen selbst stehen in upper.ts und lower.ts.

import type { Scene } from './scene'

export interface Exercise {
  /** Blickwinkel: [Drehung, Neigung von oben], siehe `viewFrom` in space.ts */
  view: [turn: number, rise: number]
  /** Stand der Bewegung für das Standbild: 0 = Anfang der Wiederholung, 1 = Umkehrpunkt */
  still: number
  /** Die Übung beginnt mit dem Absenken, zum Beispiel Kniebeugen. */
  lowerFirst?: boolean
  draw: (scene: Scene, t: number) => void
}
