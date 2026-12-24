import { Component, useEffect, useRef, useState, type ReactNode } from 'react'

/*
 * Kleine Helfer für Bewegung. Die meisten Animationen stehen in src/styles.css,
 * hier ist nur, was sich ohne Code nicht machen lässt.
 */

/** true = auf dem Gerät ist „Bewegung reduzieren" eingeschaltet */
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms)
  })

/**
 * Eine laufende Uhr. DM Sans hat verschieden breite Ziffern, deshalb bekommt jede denselben Platz (`.wn-digit`).
 * Sonst rückten Minuten und Doppelpunkt jede Sekunde hin und her. Nur die Stunde steht dicht, sie wechselt selten.
 */
export const Digits = ({ text }: { text: string }) =>
  [...text].map((sign, i) =>
    sign >= '0' && sign <= '9' && !(i === 0 && /^\d:\d\d:/.test(text)) ? (
      <span key={i} className="wn-digit">
        {sign}
      </span>
    ) : (
      <span key={i} className={sign === ':' ? 'wn-colon' : undefined}>
        {sign}
      </span>
    ),
  )

/**
 * Lässt eine Zahl ein kleines Stück hereinrollen, wenn sie sich ändert:
 * von unten, wenn sie größer wird, von oben, wenn sie kleiner wird.
 * Das Element braucht `display: inline-block`.
 */
export function useRoll<T extends HTMLElement>(value: number | null) {
  const ref = useRef<T>(null)
  const before = useRef(value)
  useEffect(() => {
    const previous = before.current
    before.current = value
    const element = ref.current
    if (!element || previous === null || value === null || previous === value) return
    if (reducedMotion() || typeof element.animate !== 'function') return
    element.animate(
      [
        { transform: `translateY(${value > previous ? 10 : -10}px)`, opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 170, easing: 'ease-out' },
    )
  }, [value])
  return ref
}

/** Dauer des Gleitens in Millisekunden, die Kurve entspricht --ease in src/styles.css */
const GLIDE_MS = 320
const GLIDE_EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
const GLIDE_ID = 'glide'

interface Places {
  scroll: number
  tops: Map<HTMLElement, number>
}

function measure(elements: (HTMLElement | null)[]): Places {
  const tops = new Map<HTMLElement, number>()
  for (const element of elements) {
    if (element?.isConnected) tops.set(element, element.getBoundingClientRect().top)
  }
  return { scroll: window.scrollY, tops }
}

interface GlideProps {
  /** Ändert sich dieser Wert, hat sich die Anordnung geändert. */
  trigger: unknown
  /** Die Elemente, die an ihren neuen Platz gleiten sollen. */
  targets: () => (HTMLElement | null)[]
  children: ReactNode
}

/**
 * Lässt Elemente an ihren neuen Platz gleiten, statt zu springen.
 *
 * Die Anordnung selbst ändert sich sofort. Jedes Element wird nur für einen Moment
 * an seinen alten Platz zurückgeschoben und gleitet von dort herüber. Das Verschieben
 * (transform) rechnet das iPhone im Grafikchip. Eine Höhe, die Bild für Bild wächst,
 * muss es jedes Mal neu ausmessen, und das ruckelt.
 *
 * Als Klasse geschrieben, weil nur dort der Moment direkt vor der Änderung zu fassen ist.
 */
export class Glide extends Component<GlideProps, object, Places | null> {
  getSnapshotBeforeUpdate(previous: GlideProps): Places | null {
    if (previous.trigger === this.props.trigger || reducedMotion()) return null
    return measure(this.props.targets())
  }

  componentDidUpdate(_props: GlideProps, _state: object, before: Places | null) {
    if (!before) return
    const elements = [...before.tops.keys()].filter(
      (element) => element.isConnected && typeof element.animate === 'function',
    )
    // Läuft noch ein Gleiten, wurde eben mitten in der Bewegung gemessen: von dort geht es weiter.
    for (const element of elements) {
      for (const running of element.getAnimations?.() ?? []) {
        if (running.id === GLIDE_ID) running.cancel()
      }
    }
    const after = measure(elements)
    // Wird die Seite kürzer, rückt der Browser sie zurecht. Das zählt mit, sonst springt alles.
    const page = document.scrollingElement ?? document.documentElement
    const scroll = Math.min(after.scroll, Math.max(0, page.scrollHeight - page.clientHeight))
    for (const element of elements) {
      const now = (after.tops.get(element) ?? 0) + after.scroll - scroll
      const delta = (before.tops.get(element) ?? now) - now
      if (Math.abs(delta) < 0.5) continue
      element.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], {
        id: GLIDE_ID,
        duration: GLIDE_MS,
        easing: GLIDE_EASE,
      })
    }
  }

  render() {
    return this.props.children
  }
}

/** Zählt beim ersten Anzeigen von 0 bis zum Zielwert hoch, erst schnell, dann langsamer. */
export function useCountUp(target: number, duration = 800, delay = 300): number {
  const [value, setValue] = useState(() => (reducedMotion() ? target : 0))
  useEffect(() => {
    if (reducedMotion()) {
      setValue(target)
      return
    }
    let frame = 0
    let start: number | null = null
    const tick = (now: number) => {
      if (start === null) start = now
      const progress = Math.min(1, Math.max(0, (now - start - delay) / duration))
      setValue(target * (1 - Math.pow(1 - progress, 3)))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, duration, delay])
  return value
}

interface CheckProps {
  size: number
  strokeWidth?: number
  className?: string
  /** Für Vorlese-Funktionen. Ohne Angabe ist der Haken reine Zierde. */
  label?: string
}

/** Haken, der sich beim Erscheinen zeichnet (Animation `check-draw` in src/styles.css). */
export function DrawnCheck({ size, strokeWidth = 1.5, className, label }: CheckProps) {
  return (
    <svg
      className={className ? `drawn-check ${className}` : 'drawn-check'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d="M4 12.5l5 5L20 6.5" />
    </svg>
  )
}
