import { useRef, useState } from 'react'

interface Props {
  /** Text, mit dem das Feld startet, z. B. "47,5" */
  initial: string
  /** Wird beim Verlassen des Felds oder bei Enter aufgerufen */
  onCommit: (text: string) => void
  /** Wird bei Escape aufgerufen */
  onCancel: () => void
  /** Meldet jeden Tastendruck, falls der Aufrufer den Text schon vor dem Bestätigen braucht */
  onChange?: (text: string) => void
  /** Beschriftung für die Vorlese-Funktion. Ohne Angabe "Gewicht in Kilo". */
  label?: string
  /** true = nur ganze Zahlen (Wiederholungen): Tastatur ohne Komma */
  whole?: boolean
}

/** Eingabefeld für ein Gewicht mit Zahlentastatur. Übernimmt den Wert beim Verlassen des Felds. */
export function WeightInput({ initial, onCommit, onCancel, onChange, label, whole }: Props) {
  const [text, setText] = useState(initial)
  const cancelled = useRef(false)
  return (
    <input
      className="weight-input num"
      inputMode={whole ? 'numeric' : 'decimal'}
      enterKeyHint="done"
      autoFocus
      // Ein Detailfenster setzt den Cursor damit selbst, sobald es offen ist (src/Dialog.tsx).
      data-autofocus
      value={text}
      placeholder="0"
      aria-label={label ?? 'Gewicht in Kilo'}
      onChange={(e) => {
        setText(e.target.value)
        onChange?.(e.target.value)
      }}
      onFocus={(e) => e.target.select()}
      onBlur={() => {
        if (!cancelled.current) onCommit(text)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          cancelled.current = true
          onCancel()
        }
      }}
    />
  )
}
