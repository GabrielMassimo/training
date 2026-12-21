import { useLiveQuery } from 'dexie-react-hooks'
import { daysSince, formatLastTime } from './format'
import { loadLastStretch } from './queries'
import { ROUND_MINUTES, STRETCHES } from './stretching'

interface Props {
  onStart: () => void
}

/**
 * Zeile „Dehnen" auf dem Startbildschirm: zeigt, ob heute schon gedehnt wurde, und startet
 * die Runde. Das Dehnen ist getrennt vom Training und zählt nicht für Serie und Wochenziel.
 */
export function StretchRow({ onStart }: Props) {
  // undefined = wird noch geladen, null = noch nie gedehnt
  const last = useLiveQuery(loadLastStretch, [])
  if (last === undefined) return null

  const now = Date.now()
  const today = last !== null && daysSince(last.doneAt, now) === 0
  const length = `rund ${ROUND_MINUTES} Minuten`
  const detail = !last
    ? `${STRETCHES.length} Übungen · ${length}`
    : today
      ? 'Heute gedehnt'
      : `Zuletzt ${formatLastTime(last.doneAt, now)} · ${length}`

  return (
    <div className="wn-weight wn-stretch-row">
      <div className="wn-copy">
        <h2 className="wn-label">Dehnen</h2>
        <p className="wn-detail">{detail}</p>
      </div>
      <button type="button" onClick={onStart} aria-label={today ? 'Noch einmal dehnen' : 'Dehnen starten'}>
        {today ? 'Noch einmal' : 'Starten'}
        <svg
          width="16"
          height="22"
          viewBox="0 0 16 22"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden="true"
        >
          <path d="m4 5 6 6-6 6" />
        </svg>
      </button>
    </div>
  )
}
