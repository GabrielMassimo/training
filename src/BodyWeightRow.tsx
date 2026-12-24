import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Minus, Plus } from 'lucide-react'
import { saveBodyWeight } from './actions'
import { Dialog } from './Dialog'
import { loadBodyWeights, WEIGH_EVERY_DAYS } from './queries'
import { daysSince, formatKg, formatLastTime, parseBodyKg } from './format'
import { Hills } from './Hills'
import { WeightInput } from './WeightInput'
import sign from './images/zeichen/gewicht.webp'

/** Schrittweite von Plus und Minus in kg */
const STEP = 0.1

/**
 * Zeile „Körpergewicht" auf dem Startbildschirm: zeigt den letzten Wert und öffnet das Fenster
 * zum Eintragen. Liegt der letzte Eintrag eine Woche zurück, erinnert sie ans Wiegen.
 */
export function BodyWeightRow() {
  const entries = useLiveQuery(loadBodyWeights, [])
  const [open, setOpen] = useState(false)
  // Der Wert, der gerade eingestellt wird. null = noch keiner.
  const [draft, setDraft] = useState<number | null>(null)
  const [typing, setTyping] = useState(false)
  const [invalid, setInvalid] = useState(false)
  // Text im Eingabefeld, solange getippt wird
  const typed = useRef('')

  if (!entries) return null

  const now = Date.now()
  const last = entries[entries.length - 1]
  const days = last ? daysSince(last.measuredAt, now) : null
  const due = days === null || days >= WEIGH_EVERY_DAYS

  const start = () => {
    setDraft(last?.weight ?? null)
    // Ohne früheren Wert gibt es nichts zum Verstellen: gleich die Tastatur öffnen.
    setTyping(!last)
    setInvalid(false)
    typed.current = ''
    setOpen(true)
  }

  const type = () => {
    typed.current = draft !== null ? formatKg(draft) : ''
    setTyping(true)
  }

  const step = (delta: number) => {
    setInvalid(false)
    setDraft((d) => (d === null ? d : Math.min(400, Math.max(20, Math.round((d + delta) * 10) / 10))))
  }

  const commit = (text: string) => {
    const value = parseBodyKg(text)
    if (value !== null) setDraft(value)
    setInvalid(value === null && text.trim() !== '')
    setTyping(false)
  }

  const save = async () => {
    // Wird gespeichert, während das Eingabefeld noch offen ist, zählt der getippte Text.
    const value = typing ? parseBodyKg(typed.current) : draft
    // Nach einer ungültigen Eingabe nicht stillschweigend den alten Wert speichern.
    if (value === null || (!typing && invalid)) {
      setInvalid(true)
      return
    }
    await saveBodyWeight(value)
    setTyping(false)
    setOpen(false)
  }

  // Mit geschützten Leerzeichen bricht die Angabe nur hinter dem Punkt um.
  const lastText = last ? `${formatKg(last.weight)}\u00a0kg\u00a0· ${formatLastTime(last.measuredAt, now).replaceAll(' ', '\u00a0')}` : null

  return (
    <div className="wn-weight">
      <Hills place="weight" />
      <img className="wn-sign" src={sign} alt="" />
      <div className="wn-copy">
        <h2 className="wn-label">Körper&shy;gewicht</h2>
        <p className="wn-detail">{lastText ?? 'Noch nicht eingetragen'}</p>
        {due && last && <p className="wn-detail">Zeit zum Wiegen</p>}
      </div>
      <button
        type="button"
        onClick={start}
        aria-haspopup="dialog"
        aria-label={days === 0 ? 'Körpergewicht ändern' : 'Körpergewicht eintragen'}
      >
        {days === 0 ? 'Ändern' : 'Eintragen'}
        <svg
          width="13"
          height="13"
          viewBox="0 0 18 18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M9 1v16M1 9h16" />
        </svg>
      </button>

      {open && (
        <Dialog
          title="Körpergewicht"
          eyebrow={lastText ? `Zuletzt ${lastText}` : 'Dein erster Eintrag'}
          top
          onClose={() => setOpen(false)}
        >
          <div className="wn-stepper">
            <button
              type="button"
              className="wn-round"
              onClick={() => step(-STEP)}
              disabled={draft === null || typing}
              aria-label="0,1 Kilo weniger"
            >
              <Minus size={22} strokeWidth={1.5} aria-hidden="true" />
            </button>
            {typing ? (
              <WeightInput
                initial={typed.current}
                onCommit={commit}
                onCancel={() => setTyping(false)}
                onChange={(text) => {
                  typed.current = text
                }}
              />
            ) : (
              <button
                type="button"
                className="wn-amount"
                onClick={type}
                aria-label={
                  draft !== null
                    ? `${formatKg(draft)} Kilo. Tippen, um das Gewicht direkt einzugeben.`
                    : 'Gewicht eingeben'
                }
              >
                {draft !== null ? formatKg(draft) : '–'}
                <small>kg</small>
              </button>
            )}
            <button
              type="button"
              className="wn-round"
              onClick={() => step(STEP)}
              disabled={draft === null || typing}
              aria-label="0,1 Kilo mehr"
            >
              <Plus size={22} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>

          {invalid && (
            <p className="wn-error" role="alert">
              Bitte ein Gewicht zwischen 20 und 400 kg eingeben.
            </p>
          )}

          <div className="wn-dialog__actions">
            <button type="button" className="wn-primary" onClick={save}>
              Speichern
            </button>
            <button type="button" className="wn-quiet" onClick={() => setOpen(false)}>
              Abbrechen
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
