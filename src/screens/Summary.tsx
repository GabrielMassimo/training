import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { WORKOUT_NAMES } from '../db'
import {
  countWeek,
  loadSession,
  WEEK_GOAL,
  type SessionDetails,
  type SessionRow,
} from '../queries'
import { formatAmount, formatClock, formatCount, formatKg, formatLongDate, unitLabel } from '../format'
import { useDaytime } from '../daytime'
import { loadPoints } from '../points'
import { loadStreak, type Streak } from '../streak'
import { Flame } from '../StreakFlame'
import { DoneMark } from '../Enso'
import { TreeBand } from '../TreeBand'
import { reducedMotion, useCountUp, useRoll } from '../motion'

interface Props {
  sessionId: string
  onClose: () => void
}

/** Nach so langer Zeit füllt sich das Segment dieses Trainings (passend zu `.wn-track .is-new` in src/walnut.css). */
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
      points: (await loadPoints()).total,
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
  data: { session, rows, weekCount, streak, points },
  onClose,
}: {
  data: SessionDetails & { weekCount: number; streak: Streak; points: number }
  onClose: () => void
}) {
  const daytime = useDaytime()
  const endedAt = session.endedAt ?? session.startedAt
  const shownMs = useCountUp(endedAt - session.startedAt)

  // Die Woche zählt erst weiter, wenn sich das Segment dieses Trainings füllt.
  const [counted, setCounted] = useState(() => (reducedMotion() ? weekCount : weekCount - 1))
  useEffect(() => {
    const id = window.setTimeout(() => setCounted(weekCount), reducedMotion() ? 0 : WEEK_DELAY_MS)
    return () => window.clearTimeout(id)
  }, [weekCount])
  const countRef = useRoll<HTMLSpanElement>(counted)

  // Die Punkte dieses Trainings kommen im selben Moment dazu.
  const earned = streak.pointsOf.get(session.id) ?? 0
  const shownPoints = counted === weekCount ? points : points - earned
  const pointsRef = useRoll<HTMLSpanElement>(shownPoints)

  // Neue Bestwerte stehen oben für sich, die übrigen Übungen unten. So steht jede genau einmal da.
  const records = rows.filter((row) => row.beaten !== null)
  const others = rows.filter((row) => row.beaten === null)

  return (
    <main className="wn wn-summary">
      <header className="wn-sum-head">
        <DoneMark />
        <p className="wn-detail">
          {WORKOUT_NAMES[session.workout]} · {formatLongDate(session.startedAt)}
        </p>
        <h1>Geschafft</h1>
        <p className="wn-sum-clock" aria-label={formatClock(endedAt - session.startedAt)}>
          {formatClock(shownMs)}
        </p>
        <p className="wn-detail">Trainingsdauer</p>
      </header>

      <TreeBand daytime={daytime} gained={{ points: earned, blooms: records.length > 0 ? 1 : 0 }} />

      {records.length > 0 && (
        <section className="wn-sum-best">
          <h2 className="wn-label">
            {records.length === 1 ? 'Neuer Bestwert' : `${records.length} neue Bestwerte`}
          </h2>
          <ul>
            {records.map((row) => (
              <BestRow key={row.id} row={row} reached={counted === weekCount} />
            ))}
          </ul>
        </section>
      )}

      <section className="wn-sum-week" aria-label="Wochenziel, Serie und Punkte">
        <div className="wn-stat">
          <h2 className="wn-label">Diese Woche</h2>
          <span className="wn-value">
            <span ref={countRef} className="wn-roll">
              {Math.max(0, counted)}
            </span>{' '}
            von {WEEK_GOAL}
          </span>
        </div>
        <div className="wn-track" aria-hidden="true">
          {Array.from({ length: WEEK_GOAL }, (_, i) => (
            <span
              key={i}
              className={`${i < weekCount ? 'is-on' : ''}${i === weekCount - 1 ? ' is-new' : ''}`}
            />
          ))}
        </div>
        <dl className="wn-sum-rows">
          <div>
            <dt className="wn-label">
              Serie
              <Flame />
            </dt>
            <dd>
              {streak.weeks === 1 ? '1 Woche' : `${streak.weeks} Wochen`} ·{' '}
              {streak.trainings === 1 ? '1 Training' : `${streak.trainings} Trainings`}
            </dd>
          </div>
          <div>
            <dt className="wn-label">Punkte</dt>
            <dd>
              +{earned} ·{' '}
              <span ref={pointsRef} className="wn-roll">
                {formatCount(shownPoints)}
              </span>{' '}
              gesamt
            </dd>
          </div>
        </dl>
      </section>

      {others.length > 0 && (
        <section className="wn-sum-others">
          {records.length > 0 && <h2 className="wn-label">Weitere Übungen</h2>}
          <ul className="wn-values">
            {others.map((row) => (
              <li key={row.id}>
                <span>{row.name}</span>
                <span>{formatAmount(row.weight, row.unit)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <button type="button" className="wn-primary" onClick={onClose}>
        Fertig
      </button>
    </main>
  )
}

/** Ein neuer Bestwert: Die Zahl rollt vom bisherigen Bestwert auf den neuen. */
function BestRow({ row, reached }: { row: SessionRow; reached: boolean }) {
  const before = row.beaten ?? row.weight
  const shown = reached ? row.weight : before
  const ref = useRoll<HTMLSpanElement>(shown)
  return (
    <li>
      <span className="wn-copy">
        <span className="wn-name">{row.name}</span>
        <span className="wn-detail">bisher {formatAmount(before, row.unit)}</span>
      </span>
      <span className="wn-sum-best__value" aria-label={formatAmount(row.weight, row.unit)}>
        <span ref={ref} className="wn-roll">
          {formatKg(shown)}
        </span>{' '}
        {unitLabel(row.unit)}
      </span>
    </li>
  )
}
