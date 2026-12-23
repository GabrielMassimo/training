// Alle Dehnübungen in 3D. Der Name ist die Kennung der Übung (src/stretching.ts) ohne „dehnen-",
// so heißt auch die Datei mit den Formen: src/body/haltung-<name>.bin.

import { butterfly } from './butterfly.ts'
import { cobra } from './cobra.ts'
import { dog } from './dog.ts'
import { door } from './door.ts'
import { fold } from './fold.ts'
import { catCow, child } from './fours.ts'
import { glute } from './glute.ts'
import { lunge } from './lunge.ts'
import type { Motion } from './motion.ts'
import { twist } from './twist.ts'

export const MOTIONS: Record<string, Motion> = {
  'katze-kuh': catCow,
  kindhaltung: child,
  hund: dog,
  kobra: cobra,
  hueftbeuger: lunge,
  vorbeuge: fold,
  gesaess: glute,
  schmetterling: butterfly,
  drehung: twist,
  brust: door,
}
