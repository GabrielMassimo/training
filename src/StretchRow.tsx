import { useLiveQuery } from 'dexie-react-hooks'
import { daysSince, formatLastTime } from './format'
import { Hills } from './Hills'
import { DrawnCheck } from './motion'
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
  // Vor dem Punkt steht ein geschütztes Leerzeichen: Bricht die Angabe um, beginnt die zweite
  // Zeile nicht mit dem Punkt.
  const detail = !last
    ? `${STRETCHES.length} Übungen\u00a0· ${length}`
    : today
      ? 'Heute gedehnt'
      : `Zuletzt ${formatLastTime(last.doneAt, now)}\u00a0· ${length}`

  return (
    <div className="wn-weight">
      <Hills place="stretch" />
      <div className="wn-copy">
        <h2 className="wn-label">Dehnen</h2>
        <p className="wn-detail">
          {today && (
            <>
              <DrawnCheck className="wn-ok" size={17} strokeWidth={2} />{' '}
            </>
          )}
          {detail}
        </p>
      </div>
      <button type="button" onClick={onStart} aria-label={today ? 'Noch einmal dehnen' : 'Dehnen starten'}>
        {today ? 'Noch einmal' : 'Starten'}
        {/* Derselbe Pfeil wie in den Listen, hier ohne den leeren Rand um das Zeichen */}
        <svg
          width="8"
          height="14"
          viewBox="3 4 8 14"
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
