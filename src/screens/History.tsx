import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { WORKOUT_NAMES } from '../db'
import { deleteSession } from '../actions'
import { Calendar } from '../Calendar'
import { Dialog } from '../Dialog'
import { TreeView } from '../TreeView'
import { loadHistory, loadSession, loadStretchTimes, type HistoryItem } from '../queries'
import {
  formatAmount,
  formatFullDate,
  formatMinutes,
  formatMonth,
  formatSets,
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
  // Die Liste lädt hier und nicht erst in der Übersicht. So steht sie beim Zurückkommen
  // sofort wieder da, und die Seite kann an ihre alte Stelle zurück (siehe src/App.tsx).
  const items = useLiveQuery(loadHistory, [])
  const stretches = useLiveQuery(loadStretchTimes, [])

  if (sessionId) return <SessionDetail sessionId={sessionId} onBack={() => onSelect(null)} />
  if (!items || !stretches) return null
  return (
    <SessionList items={items} stretches={stretches} month={month} onMonth={setMonth} onSelect={onSelect} />
  )
}

function SessionList({
  items,
  stretches,
  month,
  onMonth,
  onSelect,
}: {
  items: HistoryItem[]
  stretches: number[]
  month: number
  onMonth: (month: number) => void
  onSelect: (sessionId: string) => void
}) {
  // Nach Monat gruppieren. Die Liste ist schon nach Datum sortiert, das neueste zuerst.
  const months: { title: string; items: HistoryItem[] }[] = []
  for (const item of items) {
    const title = formatMonth(item.session.startedAt)
    const last = months[months.length - 1]
    if (last?.title === title) last.items.push(item)
    else months.push({ title, items: [item] })
  }

  return (
    <main className="wn wn-page">
      <header className="wn-page-head">
        <p className="wn-detail">
          {items.length === 1 ? '1 Training' : `${items.length} Trainings`}
        </p>
        <h1 className="wn-title">Verlauf</h1>
      </header>

      <TreeView />

      {items.length === 0 && (
        <section className="wn-empty">
          <h2 className="wn-label">Noch keine Trainings</h2>
          <p className="wn-detail">Starte ein Training. Nach dem Beenden erscheint es hier.</p>
        </section>
      )}

      {items.length > 0 && (
        <Calendar
          month={month}
          sessions={items.map((item) => item.session)}
          stretches={stretches}
          onMonth={onMonth}
          onOpen={onSelect}
        />
      )}

      {months.map((group) => (
        <section key={group.title} className="wn-group">
          <h2 className="wn-label">{group.title}</h2>
          <ul className="wn-list">
            {group.items.map(({ session, count }) => (
              <li key={session.id}>
                <button type="button" className="wn-hrow" onClick={() => onSelect(session.id)}>
                  <span className="wn-copy">
                    <span className="wn-name">{formatShortDate(session.startedAt)}</span>
                    <span className="wn-detail">
                      {WORKOUT_NAMES[session.workout]} · {count === 1 ? '1 Übung' : `${count} Übungen`}
                    </span>
                  </span>
                  <span className="wn-hrow__side">
                    {formatMinutes((session.endedAt ?? session.startedAt) - session.startedAt)}
                    <ChevronRight size={22} strokeWidth={1.5} aria-hidden="true" />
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

  useEffect(() => {
    if (data === null) onBack()
  }, [data, onBack])

  if (!data) return null

  const { session, rows } = data
  const endedAt = session.endedAt ?? session.startedAt
  // „Donnerstag, 17. Dezember 2026": Nach dem Wochentag beginnt eine neue Zeile.
  const [weekday, ...date] = formatFullDate(session.startedAt).split(', ')

  const remove = () => {
    setConfirming(false)
    void deleteSession(session.id)
  }

  return (
    <main className="wn wn-page">
      <button type="button" className="wn-back" onClick={onBack}>
        <ChevronLeft size={24} strokeWidth={1.5} aria-hidden="true" />
        Verlauf
      </button>

      <header className="wn-page-head">
        <p className="wn-detail">{WORKOUT_NAMES[session.workout]}</p>
        <h1 className="wn-title wn-title--detail">
          {date.length > 0 ? (
            <>
              {weekday},<br />
              {date.join(', ')}
            </>
          ) : (
            weekday
          )}
        </h1>
        <p className="wn-detail">
          Start {formatTime(session.startedAt)} Uhr · Dauer {formatMinutes(endedAt - session.startedAt)}
        </p>
      </header>

      <ul className="wn-values wn-values--tall">
        {rows.map((row) => (
          <li key={row.id}>
            <span>
              {row.name}
              {row.beaten !== null && <small className="wn-best">Neuer Bestwert</small>}
              {row.sets > 0 && <small className="wn-setcount">{formatSets(row.sets)}</small>}
            </span>
            <span>{formatAmount(row.weight, row.unit)}</span>
          </li>
        ))}
      </ul>

      <footer className="wn-page-foot">
        <button type="button" className="wn-quiet" onClick={() => setConfirming(true)}>
          Training löschen
        </button>
      </footer>

      {confirming && (
        <Dialog sheet title="Training löschen?" onClose={() => setConfirming(false)}>
          <p>Das lässt sich nicht rückgängig machen.</p>
          <div className="wn-dialog__actions">
            <button type="button" className="wn-primary" onClick={remove}>
              Endgültig löschen
            </button>
            <button type="button" className="wn-secondary" onClick={() => setConfirming(false)}>
              Behalten
            </button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
