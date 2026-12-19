import { useEffect, useRef, useState } from 'react'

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
