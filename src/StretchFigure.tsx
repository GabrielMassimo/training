import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import { reducedMotion } from './motion'
import { FIELD, stretchFigureFor, type Shape } from './stretchFigures'

/** Die Figur wartet kurz, bis der Name der Übung gelesen ist. */
const START_DELAY = 400
/** So lange braucht sie aus der lockeren Haltung in die Dehnung. */
const ENTER_MS = 2600
/** Ein ruhiger Atemzug, ein und aus */
const BREATH_MS = 6000
/** So viel der Bewegung gibt sie beim Einatmen nach. Mehr sähe nach Wippen aus. */
const GIVE = 0.07
/** Katze-Kuh: einmal hin und zurück */
const FLOW_MS = 7000

const smooth = (t: number) => t * t * (3 - 2 * t)
const wave = (ms: number, period: number) => 0.5 - 0.5 * Math.cos((ms / period) * 2 * Math.PI)

interface Props {
  /** Kennung der Dehnübung */
  id: string
  /** Die Figur bewegt sich. Bei einer Pause bleibt sie stehen, wo sie ist. */
  running: boolean
  /** true = die zweite Seite einer Übung, die Figur steht dann seitenverkehrt */
  second: boolean
}

function apply(svg: SVGSVGElement, shapes: Shape[]) {
  shapes.forEach((shape, i) => {
    const node = svg.children[i]
    if (!node) return
    node.setAttribute('d', shape.d)
    node.setAttribute('opacity', String(shape.opacity))
  })
}

/**
 * Gezeichneter Körper, der eine Dehnübung vormacht. Er geht einmal in die Dehnung und hält sie,
 * dabei atmet er. Nur Katze-Kuh wechselt die ganze Zeit. Für jede Übung und jede Seite neu
 * einsetzen (`key`), dann beginnt er wieder in der lockeren Haltung.
 */
export const StretchFigure = memo(function StretchFigure({ id, running, second }: Props) {
  const ref = useRef<SVGSVGElement>(null)
  const figure = stretchFigureFor(id)
  /** So lange hat sich die Figur schon bewegt, in Millisekunden. Bleibt über eine Pause erhalten. */
  const moved = useRef(0)

  // Wer „Bewegung reduzieren" eingeschaltet hat, sieht die Figur gleich in der Dehnung.
  const first = useMemo(() => figure?.shapes(reducedMotion() ? 1 : 0, 0) ?? [], [figure])

  useLayoutEffect(() => {
    const svg = ref.current
    if (!figure || !running || !svg || reducedMotion()) return
    const draw = (ms: number) => {
      if (figure.kind === 'flow') {
        const t = wave(ms, FLOW_MS)
        apply(svg, figure.shapes(t, 1 - t))
        return
      }
      const breath = ms > ENTER_MS ? wave(ms - ENTER_MS, BREATH_MS) : 0
      apply(svg, figure.shapes(smooth(Math.min(1, ms / ENTER_MS)) * (1 - GIVE * breath), breath))
    }
    let last: number | null = null
    let frame = 0
    const tick = (now: number) => {
      // Nach einer Unterbrechung nicht springen: höchstens ein Zehntel je Bild weiter.
      if (last !== null) moved.current += Math.min(now - last, 100)
      last = now
      draw(moved.current)
      frame = requestAnimationFrame(tick)
    }
    const timer = window.setTimeout(
      () => {
        frame = requestAnimationFrame(tick)
      },
      moved.current === 0 ? START_DELAY : 0,
    )
    return () => {
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
    }
  }, [figure, running])

  if (!figure) return null
  const mirrored = second !== figure.secondSide
  return (
    <svg
      ref={ref}
      className={`stretch-figure${mirrored ? ' is-mirrored' : ''}${figure.cropped ? ' is-cropped' : ''}`}
      viewBox={`0 0 ${FIELD.width} ${FIELD.height}`}
      aria-hidden="true"
    >
      {first.map((shape, i) => (
        <path key={i} className={`stretch-figure__${shape.tone}`} d={shape.d} opacity={shape.opacity} />
      ))}
    </svg>
  )
})
