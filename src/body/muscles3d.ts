// Was die stehende Figur in der Statistik über Muskeln wissen muss: in welcher Reihenfolge sie im
// Netz stehen (src/body/koerper-stand.bin, gebaut von scripts/make-figure.mjs) und von welcher Seite
// man einen Körperbereich am besten sieht.

import type { Muscle, Region } from '../muscles.ts'

/**
 * Die Nummer eines Muskels im Netz ist sein Platz in dieser Liste, von 1 an. 0 heißt: kein Muskel.
 * Ändert sich die Reihenfolge, muss `node scripts/make-figure.mjs` neu laufen.
 */
export const MUSCLE_ORDER: Muscle[] = [
  'chest',
  'frontDelt',
  'sideDelt',
  'rearDelt',
  'biceps',
  'triceps',
  'forearms',
  'traps',
  'upperBack',
  'lats',
  'lowerBack',
  'abs',
  'obliques',
  'glutes',
  'quads',
  'hamstrings',
  'adductors',
  'abductors',
  'calves',
]

/**
 * Von wo man einen Bereich am besten sieht: Grad um die Figur herum (0 = von vorn, 180 = von hinten),
 * auf welcher Höhe er liegt (Meter), wie weit der Blick herangeht (1 = ganze Figur) und wie viele
 * Meter in der Breite dabei mindestens zu sehen bleiben, auch in einer schmalen Spalte.
 */
export interface Face {
  around: number
  height: number
  near: number
  wide: number
}
export const FACES: Record<Region, Face> = {
  chest: { around: 14, height: 1.3, near: 1.55, wide: 0.66 },
  back: { around: 170, height: 1.24, near: 1.45, wide: 0.68 },
  shoulders: { around: 42, height: 1.32, near: 1.55, wide: 0.68 },
  arms: { around: -28, height: 1.18, near: 1.4, wide: 0.86 },
  core: { around: 10, height: 1.16, near: 1.5, wide: 0.66 },
  glutes: { around: 160, height: 0.95, near: 1.45, wide: 0.7 },
  legs: { around: 24, height: 0.6, near: 1.35, wide: 0.7 },
}
/** Die ganze Figur auf ihrem Kreis, von vorn und von hinten, je etwas schräg */
export const WHOLE: Face = { around: 16, height: 0.868, near: 1, wide: 0.96 }
export const BEHIND = WHOLE.around + 180

/** Diese Muskeln sieht man nur von hinten. Der Rest liegt vorn oder an der Seite. */
export const AT_BACK: Muscle[] = ['rearDelt', 'triceps', 'traps', 'upperBack', 'lats', 'lowerBack', 'glutes', 'hamstrings', 'calves']
