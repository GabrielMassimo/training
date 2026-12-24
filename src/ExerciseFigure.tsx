import { useEffect, useLayoutEffect, useRef } from 'react'
import { Dumbbell } from 'lucide-react'
import { figureFor, inksOf, type Moment } from './figures'
import { reducedMotion } from './motion'

/** Die Figur wartet, bis die Karte aufgeklappt ist. Beides zugleich ist auf dem iPhone zu viel. */
const START_DELAY = 400
/** Erst wenn sich die Bewegung um so viel verändert hat, wird neu gezeichnet. Das spart Akku. */
const STEP = 0.006
/** Dauert das Zeichnen eines Bildes im Schnitt länger als so viele Millisekunden, wird gröber gezeichnet. */
const SLOW_MS = 9
/** Über so viele Bilder wird gemessen. */
const MEASURED = 30
/** Mehr Bildpunkte je Punkt bringen bei dieser Größe nichts, danach die Stufen für langsame Geräte. */
const DENSITY = [3, 2, 1.5]

interface Props {
  /** Kennung der Übung */
  id: string
  /** Höhe in px, ohne `wide` auch die Breite */
  size: number
  /** Breite in px, falls die Figur nicht quadratisch stehen soll. Liegende Übungen werden dann größer. */
  wide?: number
  /** Die Figur führt die Übung aus. Ohne das steht sie still. */
  animated?: boolean
  /** Für Listen: Übungen ohne Figur bekommen ein neutrales Zeichen, damit die Zeilen bündig bleiben. */
  placeholder?: boolean
}

/** Gezeichnete Figur, die eine Kraftübung zeigt. Eigene Übungen haben keine. */
export function ExerciseFigure({ id, size, wide = size, animated = false, placeholder = false }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  /** Stufe in DENSITY. Sie bleibt, solange die Figur zu sehen ist. */
  const grade = useRef(0)
  /** Was gerade zu sehen ist, falls das Bild noch einmal gebraucht wird. null = das Standbild */
  const shown = useRef<Moment | null>(null)
  const figure = figureFor(id)

  // Das Standbild, noch bevor die Seite zu sehen ist
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!figure || !canvas) return
    const draw = () => paint(shown.current ?? figure.still, canvas, figure, wide, size, grade.current)
    shown.current = null
    draw()
    // Braucht das Gerät Speicher, leert es Leinwände im Hintergrund. Danach wird neu gezeichnet. Safari meldet das
    // nicht, deshalb auch jedes Mal, wenn die App wieder nach vorn kommt, und zwar kurz danach: Manchmal erfährt die
    // Seite erst dann, dass etwas fehlt.
    let timer = 0
    const back = () => {
      window.clearTimeout(timer)
      if (!document.hidden) timer = window.setTimeout(draw, 300)
    }
    canvas.addEventListener('contextrestored', draw)
    document.addEventListener('visibilitychange', back)
    return () => {
      window.clearTimeout(timer)
      canvas.removeEventListener('contextrestored', draw)
      document.removeEventListener('visibilitychange', back)
    }
  }, [figure, size, wide])

  // Wer am iPhone „Bewegung reduzieren" eingeschaltet hat, sieht nur das Standbild.
  useEffect(() => {
    const canvas = ref.current
    if (!figure || !animated || !canvas || reducedMotion()) return
    let moved = 0
    let last: number | null = null
    let frame = 0
    let timer = 0
    let seen = false
    let drawn = figure.still
    let count = 0
    let spent = 0

    const tick = (now: number) => {
      // Nach einer Unterbrechung nicht springen: höchstens ein Zehntel je Bild weiter.
      if (last !== null) moved += Math.min(now - last, 100)
      last = now
      const moment = figure.momentAt(moved)
      if (changed(moment, drawn)) {
        const begin = performance.now()
        paint(moment, canvas, figure, wide, size, grade.current)
        drawn = shown.current = moment
        count += 1
        spent += performance.now() - begin
        if (count === MEASURED) {
          if (spent / count > SLOW_MS && grade.current < DENSITY.length - 1) grade.current += 1
          count = 0
          spent = 0
        }
      }
      frame = requestAnimationFrame(tick)
    }
    const stop = () => {
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
      last = null
    }
    const start = () => {
      stop()
      if (!seen || document.hidden) return
      timer = window.setTimeout(
        () => {
          frame = requestAnimationFrame(tick)
        },
        moved === 0 ? START_DELAY : 0,
      )
    }
    const watch = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting
      start()
    })
    watch.observe(canvas)
    document.addEventListener('visibilitychange', start)
    return () => {
      stop()
      watch.disconnect()
      document.removeEventListener('visibilitychange', start)
      shown.current = null
      paint(figure.still, canvas, figure, wide, size, grade.current)
    }
  }, [figure, animated, size, wide])

  if (!figure) {
    if (!placeholder) return null
    return (
      <span className="figure figure--none" style={{ width: size, height: size }} aria-hidden="true">
        <Dumbbell size={Math.round(size * 0.5)} strokeWidth={1.5} />
      </span>
    )
  }

  // Über die Variablen kann das CSS die Figur auf schmalen Displays kleiner machen.
  return (
    <canvas
      ref={ref}
      className="figure"
      style={{ width: `var(--figure-wide, ${wide}px)`, height: `var(--figure-high, ${size}px)` }}
      aria-hidden="true"
    />
  )
}

/** Lohnt ein neues Bild? Atem und Leuchten verändern wenig, dort genügen größere Schritte. */
const changed = (a: Moment, b: Moment) =>
  Math.abs(a.t - b.t) > STEP ||
  Math.abs(a.breath - b.breath) > STEP * 4 ||
  Math.abs(a.effort - b.effort) > STEP * 6 ||
  (a.t !== b.t && (a.t === 0 || a.t === 1))

/** Zeichnet einen Augenblick ohne Umweg über React. */
function paint(
  moment: Moment,
  canvas: HTMLCanvasElement,
  figure: NonNullable<ReturnType<typeof figureFor>>,
  wide: number,
  high: number,
  grade: number,
) {
  // willReadFrequently heißt hier: Der Prozessor zeichnet, nicht die Grafikeinheit. Für so kleine Bilder ist das
  // schneller. Vor allem fielen in Edge sonst manchmal alle Figuren auf einmal aus, und mit ihnen Baum und Foto.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return
  // Auf schmalen Displays macht das CSS die Figur kleiner. Gezeichnet wird in der Größe, in der sie
  // steht, sonst würde das Bild verkleinert und die feinen Striche unscharf.
  const across = canvas.clientWidth || wide
  const down = canvas.clientHeight || high
  const density = Math.min(window.devicePixelRatio || 1, DENSITY[grade])
  const width = Math.round(across * density)
  const height = Math.round(down * density)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  figure.paint(ctx, across, down, density, moment, inksOf(canvas))
}
