import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Minus, Plus } from 'lucide-react'
import { saveBodyWeight } from './actions'
import { loadBodyWeights, WEIGH_EVERY_DAYS } from './queries'
import { daysSince, formatKg, formatLastTime, parseBodyKg } from './format'
import { WeightInput } from './WeightInput'

/** Schrittweite von Plus und Minus in kg */
const STEP = 0.1

/**
 * Karte auf dem Startbildschirm: zeigt das letzte Körpergewicht und nimmt ein neues entgegen.
 * Liegt der letzte Eintrag eine Woche zurück, erinnert sie ans Wiegen.
 */
export function BodyWeightCard() {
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

  if (!open) {
    return (
      <section className="card card--row">
        <div>
          {due && (
            <p className="accent-label">
              {last ? 'Wieder Zeit zum Wiegen' : 'Einmal pro Woche wiegen'}
            </p>
          )}
          <h3>Körpergewicht</h3>
          <p className="sub num">
            {last
              ? `${formatKg(last.weight)} kg · ${formatLastTime(last.measuredAt, now)}`
              : 'Noch nicht eingetragen'}
          </p>
        </div>
        <button
          className="btn btn--quiet"
          onClick={start}
          aria-label={days === 0 ? 'Körpergewicht ändern' : 'Körpergewicht eintragen'}
        >
          {days === 0 ? 'Ändern' : 'Eintragen'}
        </button>
      </section>
    )
  }

  return (
    <section className="card">
      <div>
        <h3>Körpergewicht</h3>
        <p className="sub num">
          {last
            ? `Zuletzt ${formatKg(last.weight)} kg · ${formatLastTime(last.measuredAt, now)}`
            : 'Dein erster Eintrag'}
        </p>
      </div>

      <div className="stepper">
        <button
          className="round"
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
            className="weight"
            onClick={type}
            aria-label={
              draft !== null
                ? `${formatKg(draft)} Kilo. Tippen, um das Gewicht direkt einzugeben.`
                : 'Gewicht eingeben'
            }
          >
            <span className="weight__value num">{draft !== null ? formatKg(draft) : '–'}</span>
            <span className="weight__unit">kg</span>
          </button>
        )}
        <button
          className="round"
          onClick={() => step(STEP)}
          disabled={draft === null || typing}
          aria-label="0,1 Kilo mehr"
        >
          <Plus size={22} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      {invalid && (
        <p className="sub" role="alert">
          Bitte ein Gewicht zwischen 20 und 400 kg eingeben.
        </p>
      )}

      <div className="card__actions">
        <button className="btn btn--outline" onClick={save}>
          Speichern
        </button>
        <button className="btn btn--text" onClick={() => setOpen(false)}>
          Abbrechen
        </button>
      </div>
    </section>
  )
}
