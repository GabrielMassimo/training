import { BREATHS, breathMinutes } from './breathing'
import { Hills } from './Hills'

interface Props {
  onOpen: () => void
}

/** Zeile „Atmen" auf dem Startbildschirm: öffnet die Auswahl der Atemübungen. */
export function BreathRow({ onOpen }: Props) {
  const minutes = BREATHS.map(breathMinutes)
  return (
    <div className="wn-weight">
      <Hills place="breath" />
      <div className="wn-copy">
        <h2 className="wn-label">Atmen</h2>
        <p className="wn-detail">
          {/* Vor dem Punkt ein geschütztes Leerzeichen, wie in den anderen Zeilen */}
          {`${BREATHS.length} Übungen\u00a0· ${Math.min(...minutes)} bis ${Math.max(...minutes)} Minuten`}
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
