import { useLiveQuery } from 'dexie-react-hooks'
import { daysSince, formatLastTime, startOfDay } from './format'
import { Hills } from './Hills'
import { DrawnCheck } from './motion'
import { loadLastStretch, loadToday } from './queries'
import { PLANS } from './stretching'
import sign from './images/zeichen/dehnen.webp'

interface Props {
  onOpen: () => void
}

/**
 * Zeile „Dehnen" auf dem Startbildschirm: zeigt, ob heute schon gedehnt wurde, und öffnet
 * die Auswahl der Runden. Das Dehnen zählt nicht für Serie und Wochenziel, nur für den Baum.
 */
export function StretchRow({ onOpen }: Props) {
  // undefined = wird noch geladen, null = noch nie gedehnt
  const last = useLiveQuery(loadLastStretch, [])
  // Bleibt die App über Nacht offen, wird am neuen Tag neu gefragt.
  const trained = useLiveQuery(loadToday, [startOfDay(Date.now())])
  if (last === undefined || trained === undefined) return null

  const now = Date.now()
  const today = last !== null && daysSince(last.doneAt, now) === 0
  // Nach dem Training steht hier die Runde, die dazu passt.
  const fits = PLANS.find((plan) => plan.after !== undefined && plan.after === trained)
  const minutes = PLANS.map((plan) => plan.minutes)
  const length = `${Math.min(...minutes)} bis ${Math.max(...minutes)} Minuten`
  // Vor dem Punkt steht ein geschütztes Leerzeichen: Bricht die Angabe um, beginnt die zweite
  // Zeile nicht mit dem Punkt.
  const detail = today
    ? 'Heute gedehnt'
    : fits
      ? `Passt heute: ${fits.name}`
      : !last
        ? `${PLANS.length} Runden\u00a0· ${length}`
        : `Zuletzt ${formatLastTime(last.doneAt, now)}`

  return (
    <div className="wn-weight">
      <Hills place="stretch" />
      <img className="wn-sign" src={sign} alt="" />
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
      <button type="button" onClick={onOpen} aria-label="Dehnrunde auswählen">
        Auswählen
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
