// Alle Dehnübungen in 3D. Der Name ist die Kennung der Übung (src/stretching.ts) ohne „dehnen-",
// so heißt auch die Datei mit den Formen: src/body/haltung-<name>.bin.

import { door } from './door.ts'
import { fold } from './fold.ts'
import { catCow, child } from './fours.ts'
import { glute } from './glute.ts'
import { lunge } from './lunge.ts'
import type { Motion } from './motion.ts'

export const MOTIONS: Record<string, Motion> = {
  'katze-kuh': catCow,
  kindhaltung: child,
  hueftbeuger: lunge,
  vorbeuge: fold,
  gesaess: glute,
  brust: door,
}
