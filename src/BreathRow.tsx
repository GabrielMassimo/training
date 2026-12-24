import { useLiveQuery } from 'dexie-react-hooks'
import { BREATHS, breathMinutes } from './breathing'
import { startOfDay } from './format'
import { Hills } from './Hills'
import { DrawnCheck } from './motion'
import { breathedToday } from './queries'

interface Props {
  onOpen: () => void
}

/** Zeile „Atmen" auf dem Startbildschirm: zeigt, ob heute schon geatmet wurde, und öffnet die Auswahl. */
export function BreathRow({ onOpen }: Props) {
  // undefined = wird noch geladen. Bleibt die App über Nacht offen, wird am neuen Tag neu gefragt.
  const today = useLiveQuery(breathedToday, [startOfDay(Date.now())])
  if (today === undefined) return null
  const minutes = BREATHS.map(breathMinutes)
  return (
    <div className="wn-weight">
      <Hills place="breath" />
      <div className="wn-copy">
        <h2 className="wn-label">Atmen</h2>
        <p className="wn-detail">
          {today ? (
            <>
              <DrawnCheck className="wn-ok" size={17} strokeWidth={2} /> Heute geatmet
            </>
          ) : (
            // Vor dem Punkt ein geschütztes Leerzeichen, wie in den anderen Zeilen
            `${BREATHS.length} Übungen\u00a0· ${Math.min(...minutes)} bis ${Math.max(...minutes)} Minuten`
          )}
        </p>
      </div>
      <button type="button" onClick={onOpen} aria-label="Atemübung auswählen">
        Auswählen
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
