import { useEffect, useRef, useState } from 'react'
import type { Daytime } from './breathing'
import type { WorkoutId } from './db'
import { reducedMotion } from './motion'
import { createStudio, FRAME_MS, loadImage, type Studio } from './studio'
import { maskOf, photoOf } from './studio-photos'

export { photoOf, useDaytime } from './studio-photos'

/** So lange wartet die Bewegung nach dem Erscheinen. Erst soll die Seite selbst stehen. */
const SETTLE_MS = 260
/** Dauert ein Bild im Schnitt länger als so viele Millisekunden, wird gröber gezeichnet. */
const SLOW_MS = 46
/** Über so viele Bilder wird gemessen, bevor sich etwas ändert */
const MEASURED = 40

/** Das Bild wacht nur beim ersten Öffnen der App auf, nicht bei jedem Wechsel zurück zur Startseite. */
let awake = false

interface Props {
  workout: WorkoutId
  daytime: Daytime
  /** Beim ersten Öffnen der App: Das Bild beginnt etwas dunkler und größer, dann kommt das Licht herein. */
  arrive?: boolean
}

/**
 * Das Studiofoto im Kopf der Startseite. Zuerst steht das Foto da, wie immer. Sobald das Gerät so weit ist,
 * liegt deckungsgleich darüber dasselbe Bild in Bewegung: Zweige, Laub, Sonnenflecken, Staub (src/studio.ts).
 * Kann das Gerät das nicht oder ist „Bewegung reduzieren" an, bleibt es beim Foto.
 */
export function StudioPhoto(props: Props) {
  // Ein anderes Foto beginnt von vorn, sonst wäre kurz das alte mit der neuen Maske zu sehen.
  return <LivingPhoto key={`${props.workout}-${props.daytime}`} {...props} />
}

function LivingPhoto({ workout, daytime, arrive = false }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [still] = useState(reducedMotion)
  const [arriving] = useState(() => arrive && !awake && !still)
  /** Das Foto ist geladen. Erst dann beginnt die Ankunft. */
  const [here, setHere] = useState(false)
  /** Das erste bewegte Bild steht. */
  const [alive, setAlive] = useState(false)
  const photo = photoOf(workout, daytime)
  const mask = maskOf(workout)

  useEffect(() => {
    if (here) awake = true
  }, [here])

  useEffect(() => {
    const element = canvas.current
    if (!element || still) return
    let studio: Studio | null = null
    let frame = 0
    let gone = false
    let seen = false
    // Die Uhr der Bewegung. Sie steht, solange nichts zu sehen ist, und beginnt jedes Mal woanders.
    let seconds = Math.random() * 600
    let last = 0
    let count = 0
    let spent = 0

    const tick = (time: number) => {
      frame = requestAnimationFrame(tick)
      const passed = time - last
      // Ein paar Millisekunden Spielraum, sonst fiele bei 60 Bildern je Sekunde jedes dritte aus.
      if (last && passed < FRAME_MS - 4) return
      last = time
      if (passed > 0 && passed < 250) {
        seconds += passed / 1000
        spent += passed
        if (++count === MEASURED) {
          if (spent / count > SLOW_MS) studio?.coarser()
          count = spent = 0
        }
      }
      studio?.draw(seconds)
    }
    const run = () => {
      cancelAnimationFrame(frame)
      frame = 0
      last = count = spent = 0
      if (studio && seen && !document.hidden) frame = requestAnimationFrame(tick)
    }

    const open = async () => {
      const [image, map] = await Promise.all([loadImage(photo), loadImage(mask)])
      if (gone) return
      const made = await createStudio(element, image, map, daytime)
      if (gone) made?.dispose()
      if (gone || !made) return
      studio = made
      studio.draw(seconds)
      run()
      // Eingeblendet wird erst, wenn das erste Bild wirklich auf dem Bildschirm sein kann.
      requestAnimationFrame(() => requestAnimationFrame(() => !gone && studio && setAlive(true)))
    }
    // Schlägt etwas fehl, bleibt das Foto stehen. Mehr muss niemand merken.
    const tryOpen = () => void open().catch((error: unknown) => console.warn('Studiofoto bleibt still', error))
    const timer = window.setTimeout(tryOpen, SETTLE_MS)

    const look = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting
      run()
    })
    look.observe(element)
    const resize = new ResizeObserver(() => studio?.draw(seconds))
    resize.observe(element)
    document.addEventListener('visibilitychange', run)

    // Nimmt das iPhone der App die Grafik weg (etwa im Hintergrund), wird alles neu aufgebaut.
    const lost = (event: Event) => {
      event.preventDefault()
      studio = null
      run()
      setAlive(false)
    }
    element.addEventListener('webglcontextlost', lost)
    element.addEventListener('webglcontextrestored', tryOpen)
    return () => {
      gone = true
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
      look.disconnect()
      resize.disconnect()
      document.removeEventListener('visibilitychange', run)
      element.removeEventListener('webglcontextlost', lost)
      element.removeEventListener('webglcontextrestored', tryOpen)
      studio?.dispose()
      studio = null
    }
  }, [photo, mask, daytime, still])

  const classes = ['wn-photo']
  if (arriving) classes.push('is-arriving')
  if (here) classes.push('is-here')
  if (alive) classes.push('is-alive')
  return (
    <div className={classes.join(' ')} aria-hidden="true">
      <div className="wn-photo-far">
        <div className="wn-photo-in">
          <img
            src={photo}
            alt=""
            fetchPriority="high"
            // Aus dem Speicher ist das Foto oft schon da, bevor React das Ereignis hört.
            ref={(image) => {
              if (image?.complete) setHere(true)
            }}
            onLoad={() => setHere(true)}
            onError={() => setHere(true)}
          />
          {!still && <canvas ref={canvas} />}
        </div>
      </div>
      {arriving && <span className="wn-photo-shade" />}
    </div>
  )
}
