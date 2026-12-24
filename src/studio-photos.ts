import type { Daytime } from './breathing'
import type { WorkoutId } from './db'
import upperDay from './images/oberkoerper.webp'
import upperDawn from './images/oberkoerper-morgen.webp'
import upperNight from './images/oberkoerper-nacht.webp'
import lowerDay from './images/unterkoerper.webp'
import lowerDawn from './images/unterkoerper-morgen.webp'
import lowerNight from './images/unterkoerper-nacht.webp'

/**
 * Die Studiofotos der Startseite: Hantelbank für den Oberkörper, Beinpresse für den Unterkörper, je für
 * Morgen, Tag und Abend. Der Tag ist das Originalfoto, die anderen rechnet scripts/make-studio.mjs daraus.
 */
const PHOTOS: Record<WorkoutId, Record<Daytime, string>> = {
  upper: { dawn: upperDawn, day: upperDay, night: upperNight },
  lower: { dawn: lowerDawn, day: lowerDay, night: lowerNight },
}

/** Das Foto zu Workout und Tageszeit */
export const photoOf = (workout: WorkoutId, daytime: Daytime) => PHOTOS[workout][daytime]
