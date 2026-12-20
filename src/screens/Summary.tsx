import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { WORKOUT_NAMES } from '../db'
import { countWeek, loadSession, WEEK_GOAL, type SessionDetails } from '../queries'
import { formatAmount, formatClock, formatCount, formatLongDate } from '../format'
import { loadStreak, type Streak } from '../streak'
import { DrawnCheck, reducedMotion, useCountUp, useRoll } from '../motion'

interface Props {
  sessionId: string
  onClose: () => void
}

/** Nach so langer Zeit füllt sich der Balken dieses Trainings (passend zu `bar-fill` in src/styles.css). */
const WEEK_DELAY_MS = 900

export function Summary({ sessionId, onClose }: Props) {
  // undefined = wird noch geladen, null = Training nicht gefunden
  const data = useLiveQuery(async () => {
    const details = await loadSession(sessionId)
    if (!details) return null
    return {
      ...details,
      weekCount: await countWeek(details.session.startedAt),
      streak: await loadStreak(),
    }
  }, [sessionId])

  useEffect(() => {
    if (data === null) onClose()
  }, [data, onClose])

  // Solange das Beenden noch gespeichert wird, gibt es noch keine Endzeit.
  if (!data || data.session.endedAt === null) return null

  return <SummaryBody data={data} onClose={onClose} />
}

function SummaryBody({
  data: { session, rows, weekCount, streak },
  onClose,
}: {
  data: SessionDetails & { weekCount: number; streak: Streak }
  onClose: () => void
}) {
  const endedAt = session.endedAt ?? session.startedAt
  const shownMs = useCountUp(endedAt - session.startedAt)

  // Die Woche zählt erst weiter, wenn sich der Balken dieses Trainings füllt.
  const [counted, setCounted] = useState(() => (reducedMotion() ? weekCount : weekCount - 1))
  useEffect(() => {
    const id = window.setTimeout(() => setCounted(weekCount), reducedMotion() ? 0 : WEEK_DELAY_MS)
    return () => window.clearTimeout(id)
  }, [weekCount])
  const countRef = useRoll<HTMLSpanElement>(counted)

  // Die Punkte dieses Trainings kommen im selben Moment dazu.
  const earned = streak.pointsOf.get(session.id) ?? 0
  const shownPoints = counted === weekCount ? streak.points : streak.points - earned
  const pointsRef = useRoll<HTMLSpanElement>(shownPoints)

  return (
    <main className="screen screen--summary">
      <header className="summary__head">
        <div className="summary__mark" aria-hidden="true">
          <DrawnCheck size={26} />
        </div>
        <p className="accent-label">
          {WORKOUT_NAMES[session.workout]} · {formatLongDate(session.startedAt)}
        </p>
        <h1>Geschafft</h1>
      </header>

      <section className="summary__time">
        <p className="summary__clock num" aria-label={formatClock(endedAt - session.startedAt)}>
          {formatClock(shownMs)}
        </p>
        <p className="sub">Trainingsdauer</p>
      </section>

      <section className="week" aria-label="Wochenziel, Serie und Punkte">
        <div className="week__row">
          <span>Diese Woche</span>
          <span className="num">
            <span ref={countRef} className="week__count">
              {Math.max(0, counted)}
            </span>{' '}
            von {WEEK_GOAL}
          </span>
        </div>
        <div className="week__bars" aria-hidden="true">
          {Array.from({ length: WEEK_GOAL }, (_, i) => (
            <span
              key={i}
              className={`week__bar${i < weekCount ? ' is-on' : ''}${i === weekCount - 1 ? ' is-new' : ''}`}
            />
          ))}
        </div>
        <div className="week__row week__row--below">
          <span>Serie</span>
          <span className="num">
            {streak.weeks === 1 ? '1 Woche' : `${streak.weeks} Wochen`} ·{' '}
            {streak.trainings === 1 ? '1 Training' : `${streak.trainings} Trainings`}
          </span>
        </div>
        <div className="week__row">
          <span>Punkte</span>
          <span className="num">
            +{earned} ·{' '}
            <span ref={pointsRef} className="week__count">
              {formatCount(shownPoints)}
            </span>{' '}
            gesamt
          </span>
        </div>
      </section>

      <ul className="summary__list">
        {rows.map((row) => (
          <li key={row.id}>
            <span>{row.name}</span>
            <span className="num">{formatAmount(row.weight, row.unit)}</span>
          </li>
        ))}
      </ul>

      <button className="btn btn--primary summary__close" onClick={onClose}>
        Fertig
      </button>
    </main>
  )
}
