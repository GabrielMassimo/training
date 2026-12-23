import { useEffect, useState } from 'react'
import { daytimeAt, type Daytime } from './breathing'
import type { WorkoutId } from './db'
import upperDay from './images/oberkoerper.webp'
import upperDawn from './images/oberkoerper-morgen.webp'
import upperNight from './images/oberkoerper-nacht.webp'
import upperMask from './images/oberkoerper-maske.webp'
import lowerDay from './images/unterkoerper.webp'
import lowerDawn from './images/unterkoerper-morgen.webp'
import lowerNight from './images/unterkoerper-nacht.webp'
import lowerMask from './images/unterkoerper-maske.webp'

/**
 * Die Studiofotos der Startseite: Hantelbank für den Oberkörper, Beinpresse für den Unterkörper, je für
 * Morgen, Tag und Abend. Der Tag ist das Originalfoto, die anderen rechnet scripts/make-studio.mjs daraus.
 */
const PHOTOS: Record<WorkoutId, Record<Daytime, string>> = {
  upper: { dawn: upperDawn, day: upperDay, night: upperNight },
  lower: { dawn: lowerDawn, day: lowerDay, night: lowerNight },
}
const MASKS: Record<WorkoutId, string> = { upper: upperMask, lower: lowerMask }

/** Das Foto zu Workout und Tageszeit, auch für das kleine Vorschaubild */
export const photoOf = (workout: WorkoutId, daytime: Daytime) => PHOTOS[workout][daytime]
/** Wo sich in diesem Foto etwas bewegen darf (siehe src/studio.ts) */
export const maskOf = (workout: WorkoutId) => MASKS[workout]

/** So oft wird nachgesehen, ob eine andere Tageszeit begonnen hat. */
const LOOK_MS = 60_000

/** Die Tageszeit jetzt. Sie wechselt auch, wenn die App offen bleibt oder später wieder aufgeht. */
export function useDaytime(): Daytime {
  const [daytime, setDaytime] = useState(() => daytimeAt(Date.now()))
  useEffect(() => {
    const look = () => setDaytime(daytimeAt(Date.now()))
    look()
    const timer = window.setInterval(look, LOOK_MS)
    document.addEventListener('visibilitychange', look)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [])
  return daytime
}
