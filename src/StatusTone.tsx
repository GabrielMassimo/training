import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

/**
 * Färbt auf dem iPhone den Bereich mit Uhrzeit und Akku, solange dieses Element da ist. Die Startseite setzt es
 * ein, solange ihre Terrasse am oberen Rand steht: Der Streifen darüber hat dann den Ton des Himmels und nicht den
 * der übrigen Seiten. Auch die Atemübungen nutzen es nachts.
 *
 * Woher das iPhone die Farbe nimmt, hängt von der iOS-Version ab: aus `theme-color` oder von einem festen Element
 * am oberen Rand. Deshalb gibt es beides. Der Streifen malt nichts (`.status-tone` in src/walnut.css), seine Farbe
 * ist nur die Angabe dazu.
 */
export function StatusTone({ color }: { color: string }) {
  const strip = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (!meta || !strip.current) return
    const before = meta.content
    meta.content = getComputedStyle(strip.current).backgroundColor
    return () => {
      meta.content = before
    }
  }, [color])

  return createPortal(
    <div ref={strip} className="status-tone" style={{ backgroundColor: color }} aria-hidden="true" />,
    document.body,
  )
}

/** Der dunkle Ton der Atemübungen bei Nacht */
export const NIGHT_TONE = 'rgb(var(--wn-shade))'
