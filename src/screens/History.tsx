import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { WORKOUT_NAMES } from '../db'
import { deleteSession } from '../actions'
import { Calendar } from '../Calendar'
import { loadHistory, loadSession, type HistoryItem } from '../queries'
import {
  formatAmount,
  formatFullDate,
  formatMinutes,
  formatMonth,
  formatShortDate,
  formatTime,
  startOfMonth,
} from '../format'

interface Props {
  /** null = Liste aller Trainings, sonst das geöffnete Training */
  sessionId: string | null
  onSelect: (sessionId: string | null) => void
}

export function History({ sessionId, onSelect }: Props) {
  // Der Monat im Kalender bleibt stehen, auch wenn man ein Training öffnet und zurückkommt.
  const [month, setMonth] = useState(() => startOfMonth(Date.now()))
  return sessionId ? (
    <SessionDetail sessionId={sessionId} onBack={() => onSelect(null)} />
  ) : (
    <SessionList month={month} onMonth={setMonth} onSelect={onSelect} />
  )
}

function SessionList({
  month,
  onMonth,
  onSelect,
}: {
  month: number
  onMonth: (month: number) => void
  onSelect: (sessionId: string) => void
}) {
  const items = useLiveQuery(loadHistory, [])
  if (!items) return null

  // Nach Monat gruppieren. Die Liste ist schon nach Datum sortiert, das neueste zuerst.
  const months: { title: string; items: HistoryItem[] }[] = []
  for (const item of items) {
    const title = formatMonth(item.session.startedAt)
    const last = months[months.length - 1]
    if (last?.title === title) last.items.push(item)
    else months.push({ title, items: [item] })
  }

  return (
    <main className="screen screen--tabs">
      <header className="home-head">
        <p className="sub num">
          {items.length === 1 ? '1 Training' : `${items.length} Trainings`}
        </p>
        <h1>Verlauf</h1>
      </header>

      {items.length === 0 && (
        <section className="empty">
          <h2>Noch keine Trainings</h2>
          <p className="sub">Starte ein Workout. Nach dem Beenden erscheint es hier.</p>
        </section>
      )}

      {items.length > 0 && (
        <Calendar
          month={month}
          sessions={items.map((item) => item.session)}
          onMonth={onMonth}
          onOpen={onSelect}
        />
      )}

      {months.map((group) => (
        <section key={group.title}>
          <h2 className="section-title">{group.title}</h2>
          <ul>
            {group.items.map(({ session, count }) => (
              <li key={session.id}>
                <button className="hrow" onClick={() => onSelect(session.id)}>
                  <span className="hrow__main">
                    <span className="hrow__title">{formatShortDate(session.startedAt)}</span>
                    <span className="sub">
                      {WORKOUT_NAMES[session.workout]} · {count === 1 ? '1 Übung' : `${count} Übungen`}
                    </span>
                  </span>
                  <span className="hrow__side num">
                    {formatMinutes((session.endedAt ?? session.startedAt) - session.startedAt)}
                    <ChevronRight size={18} strokeWidth={1.5} aria-hidden="true" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  )
}

function SessionDetail({ sessionId, onBack }: { sessionId: string; onBack: () => void }) {
  // undefined = wird noch geladen, null = Training nicht (mehr) vorhanden
  const data = useLiveQuery(() => loadSession(sessionId), [sessionId])
  const [confirming, setConfirming] = useState(false)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (data === null) onBack()
  }, [data, onBack])

  useEffect(() => {
    if (confirming) panel.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [confirming])

  if (!data) return null

  const { session, rows } = data
  const endedAt = session.endedAt ?? session.startedAt

  return (
    <main className="screen screen--tabs">
      <button className="back" onClick={onBack}>
        <ChevronLeft size={20} strokeWidth={1.5} aria-hidden="true" />
        Verlauf
      </button>

      <header className="home-head">
        <p className="accent-label">{WORKOUT_NAMES[session.workout]}</p>
        <h1>{formatFullDate(session.startedAt)}</h1>
        <p className="sub num">
          Start {formatTime(session.startedAt)} Uhr · Dauer {formatMinutes(endedAt - session.startedAt)}
        </p>
      </header>

      <ul className="summary__list">
        {rows.map((row) => (
          <li key={row.id}>
            <span>{row.name}</span>
            <span className="num">{formatAmount(row.weight, row.unit)}</span>
          </li>
        ))}
      </ul>

      <footer className="detail-foot">
        {confirming ? (
          <div className="panel" ref={panel} role="group" aria-label="Training löschen">
            <p className="panel__title">Training löschen?</p>
            <p className="sub">Das lässt sich nicht rückgängig machen.</p>
            <button className="btn btn--primary" onClick={() => deleteSession(session.id)}>
              Endgültig löschen
            </button>
            <button className="btn btn--outline" onClick={() => setConfirming(false)}>
              Behalten
            </button>
          </div>
        ) : (
          <button className="btn btn--text" onClick={() => setConfirming(true)}>
            Training löschen
          </button>
        )}
      </footer>
    </main>
  )
}
