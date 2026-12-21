import { useLayoutEffect, useRef } from 'react'
import { Dumbbell } from 'lucide-react'
import { figureFor, type Shape } from './figures'

/** Dauer einer Wiederholung: vom Anfang zum Ende und zurück, in Millisekunden. Dehnfiguren bringen eine eigene, längere mit. */
const PERIOD = 3000

/** Die Figur wartet, bis die Karte aufgeklappt ist. Beides zugleich ist auf dem iPhone zu viel. */
const START_DELAY = 400

/** So lange braucht eine Dehnfigur aus der lockeren Haltung in die Dehnung. */
const ENTER_MS = 2600

/** In der Dehnung gibt die Figur im Takt ruhigen Atmens ein wenig nach und sinkt wieder hinein. */
const BREATH_MS = 6000
const BREATH_DEPTH = 0.16

const smooth = (t: number) => t * t * (3 - 2 * t)

interface Props {
  /** Kennung der Übung */
  id: string
  /** Höhe in px. Die Breite folgt aus dem Zeichenfeld: quadratisch, bei Dehnfiguren etwas breiter. */
  size: number
  /** Die Figur führt die Übung aus. Ohne das steht sie still. */
  animated?: boolean
  /** Für Listen: Übungen ohne Figur bekommen ein neutrales Zeichen, damit die Zeilen bündig bleiben. */
  placeholder?: boolean
  /** Seitenverkehrt, für die andere Seite einer Dehnung. */
  mirrored?: boolean
  /** Strichstärke in px. Fehlt sie, richtet sie sich nach der Größe. */
  weight?: number
}

/** Setzt die Figur ohne Umweg über React in eine neue Haltung. */
function apply(svg: SVGSVGElement, shapes: Shape[]) {
  shapes.forEach((shape, i) => {
    const node = svg.children[i]
    if (!node) return
    if (shape.points !== undefined) {
      node.setAttribute('points', shape.points)
    } else {
      node.setAttribute('cx', String(shape.cx))
      node.setAttribute('cy', String(shape.cy))
    }
  })
}

/** Kleines Strichmännchen, das die Übung zeigt. Eigene Übungen haben keines. */
export function ExerciseFigure({
  id,
  size,
  animated = false,
  placeholder = false,
  mirrored = false,
  weight,
}: Props) {
  const ref = useRef<SVGSVGElement>(null)
  const figure = figureFor(id)
  /** So lange hat sich die Figur schon bewegt, in Millisekunden. Bleibt über eine Pause erhalten. */
  const moved = useRef(0)

  // Vor dem ersten Bild, damit eine Dehnfigur nicht kurz in der Dehnung aufblitzt.
  useLayoutEffect(() => {
    const svg = ref.current
    if (!figure || !animated || !svg) return
    // Wer am iPhone „Bewegung reduzieren" eingeschaltet hat, sieht das Standbild.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const period = figure.period ?? PERIOD
    // Beim Standbild einsteigen, damit die Figur am Anfang nicht springt.
    const offset = (Math.acos(1 - 2 * figure.still) / (2 * Math.PI)) * period
    const depth = figure.breath ?? BREATH_DEPTH
    const stand = (ms: number) => {
      if (figure.stretch === 'hold') {
        // Einmal in die Dehnung gehen, sie dann halten. Kein Wippen.
        const breath =
          ms > ENTER_MS ? 0.5 - 0.5 * Math.cos(((ms - ENTER_MS) / BREATH_MS) * 2 * Math.PI) : 0
        return smooth(Math.min(1, ms / ENTER_MS)) * (1 - depth * breath)
      }
      return 0.5 - 0.5 * Math.cos(((ms + offset) / period) * 2 * Math.PI)
    }
    // Eine Dehnfigur macht dort weiter, wo sie stand: am Anfang in der lockeren Haltung.
    if (figure.stretch) apply(svg, figure.shapes(stand(moved.current)))
    let last: number | null = null
    let frame = 0
    const tick = (now: number) => {
      // Nach einer Unterbrechung nicht springen: höchstens ein Zehntel je Bild weiter.
      if (last !== null) moved.current += Math.min(now - last, 100)
      last = now
      apply(svg, figure.shapes(stand(moved.current)))
      frame = requestAnimationFrame(tick)
    }
    const timer = window.setTimeout(() => {
      frame = requestAnimationFrame(tick)
    }, START_DELAY)
    return () => {
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
      // Eine Dehnfigur bleibt bei einer Pause stehen, wo sie ist. Alle anderen gehen ins Standbild zurück.
      if (figure.stretch) return
      moved.current = 0
      apply(svg, figure.shapes(figure.still))
    }
  }, [figure, animated])

  if (!figure) {
    if (!placeholder) return null
    return (
      <span className="figure figure--none" style={{ width: size, height: size }} aria-hidden="true">
        <Dumbbell size={Math.round(size * 0.5)} strokeWidth={1.5} />
      </span>
    )
  }

  // Die Strichstärke bleibt auf dem Bildschirm gleich, egal wie groß die Figur ist.
  const stroke = ((weight ?? (size >= 56 ? 2.25 : 1.5)) * figure.height) / size
  const thin = stroke * 0.6
  // Die Matte ist ein breiter, heller Streifen unter der Figur.
  const widths: Partial<Record<Shape['role'], number>> = { gear: thin, floor: thin, mat: stroke * 2.4 }

  return (
    <svg
      key={id}
      ref={ref}
      className={`figure${figure.stretch ? ' figure--stretch' : ''}${mirrored ? ' figure--mirrored' : ''}`}
      width={Math.round((size * 48) / figure.height)}
      height={size}
      viewBox={`0 0 48 ${figure.height}`}
      aria-hidden="true"
    >
      {figure.shapes(figure.still).map((shape, i) =>
        shape.points !== undefined ? (
          <polyline
            key={i}
            className={`figure__${shape.role}`}
            points={shape.points}
            strokeWidth={widths[shape.role] ?? stroke}
          />
        ) : (
          <circle
            key={i}
            className={`figure__${shape.role}`}
            cx={shape.cx}
            cy={shape.cy}
            r={shape.r}
            strokeWidth={stroke}
          />
        ),
      )}
    </svg>
  )
}
