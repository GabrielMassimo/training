import { useId, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

interface Props {
  /** Große Überschrift des Fensters */
  title: string
  /** Kleine Zeile über der Überschrift */
  eyebrow?: string
  /** true = weiter oben statt mittig, für Fenster mit Tastatur */
  top?: boolean
  onClose: () => void
  children: ReactNode
}

/**
 * Detailfenster im Design „Walnut". Es liegt über der Seite, der Rest ist so lange nicht
 * bedienbar. Schließen: Kreuz, Escape oder ein Tipp neben das Fenster.
 * Der Aufrufer zeigt es nur, solange es offen sein soll.
 *
 * Das Fenster hängt direkt an der Seite und nicht an der Stelle, die es geöffnet hat.
 * So übernimmt es keine Schrift oder Farbe von dort, etwa die helle Schrift im Bildkopf.
 */
export function Dialog({ title, eyebrow, top, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()

  // Gleich mit dem Tipp öffnen, damit das iPhone die Tastatur für ein Eingabefeld zeigt.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || el.open) return
    el.showModal()
    el.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }, [])

  const outside = (event: MouseEvent<HTMLDialogElement>) => {
    // Nur Tipps auf den abgedunkelten Rand zählen, nicht solche auf den Rand im Fenster.
    if (event.target !== event.currentTarget) return
    const box = event.currentTarget.getBoundingClientRect()
    const inside =
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom
    if (!inside) onClose()
  }

  return createPortal(
    <dialog
      ref={ref}
      className={top ? 'wn wn-dialog wn-dialog--top' : 'wn wn-dialog'}
      aria-labelledby={id}
      onClose={onClose}
      onClick={outside}
    >
      <button type="button" className="wn-dialog__close" onClick={onClose} aria-label="Schließen">
        <X size={22} strokeWidth={1.5} aria-hidden="true" />
      </button>
      {eyebrow && <p className="wn-dialog__eyebrow">{eyebrow}</p>}
      <h2 id={id}>{title}</h2>
      {children}
    </dialog>,
    document.body,
  )
}
