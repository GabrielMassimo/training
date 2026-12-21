import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

/**
 * Färbt auf dem iPhone den Bereich mit Uhrzeit und Akku dunkel, solange dieses Element da ist.
 * Die Startseite setzt es ein, solange ihr Foto am oberen Rand steht: Der Streifen darüber hat
 * dann den dunklen Ton des Fotos und nicht den hellen der übrigen Seiten.
 *
 * Woher das iPhone die Farbe nimmt, hängt von der iOS-Version ab: aus `theme-color` oder von
 * einem festen Element am oberen Rand. Deshalb gibt es beides. Der Streifen malt nichts
 * (`.status-dark` in src/walnut.css), seine Farbe dort ist die einzige Angabe dazu.
 */
export function DarkStatus() {
  const strip = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (!meta || !strip.current) return
    const light = meta.content
    meta.content = getComputedStyle(strip.current).backgroundColor
    return () => {
      meta.content = light
    }
  }, [])

  return createPortal(<div ref={strip} className="status-dark" aria-hidden="true" />, document.body)
}
