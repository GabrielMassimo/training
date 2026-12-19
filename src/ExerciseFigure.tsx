import { useEffect, useRef } from 'react'
import { Dumbbell } from 'lucide-react'
import { figureFor, type Shape } from './figures'

/** Dauer einer Wiederholung: vom Anfang zum Ende und zurück, in Millisekunden. */
const PERIOD = 3000

/** Die Figur wartet, bis die Karte aufgeklappt ist. Beides zugleich ist auf dem iPhone zu viel. */
const START_DELAY = 400

interface Props {
  /** Kennung der Übung */
  id: string
  /** Kantenlänge in px */
  size: number
  /** Die Figur führt die Übung aus. Ohne das steht sie still. */
  animated?: boolean
  /** Für Listen: Übungen ohne Figur bekommen ein neutrales Zeichen, damit die Zeilen bündig bleiben. */
  placeholder?: boolean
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
export function ExerciseFigure({ id, size, animated = false, placeholder = false }: Props) {
  const ref = useRef<SVGSVGElement>(null)
  const figure = figureFor(id)

  useEffect(() => {
    const svg = ref.current
    if (!figure || !animated || !svg) return
    // Wer am iPhone „Bewegung reduzieren" eingeschaltet hat, sieht das Standbild.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    // Beim Standbild einsteigen, damit die Figur am Anfang nicht springt.
    const offset = (Math.acos(1 - 2 * figure.still) / (2 * Math.PI)) * PERIOD
    let start: number | null = null
    let frame = 0
    const tick = (now: number) => {
      if (start === null) start = now
      const t = 0.5 - 0.5 * Math.cos(((now - start + offset) / PERIOD) * 2 * Math.PI)
      apply(svg, figure.shapes(t))
      frame = requestAnimationFrame(tick)
    }
    const timer = window.setTimeout(() => {
      frame = requestAnimationFrame(tick)
    }, START_DELAY)
    return () => {
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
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
  const stroke = ((size >= 56 ? 2.25 : 1.5) * 48) / size
  const thin = stroke * 0.6

  return (
    <svg
      key={id}
      ref={ref}
      className="figure"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-hidden="true"
    >
      {figure.shapes(figure.still).map((shape, i) =>
        shape.points !== undefined ? (
          <polyline
            key={i}
            className={`figure__${shape.role}`}
            points={shape.points}
            strokeWidth={shape.role === 'gear' || shape.role === 'floor' ? thin : stroke}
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
