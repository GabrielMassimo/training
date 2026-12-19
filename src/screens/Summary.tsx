import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check } from 'lucide-react'
import { db, WORKOUT_NAMES } from '../db'
import { formatClock, formatKg, formatLongDate } from '../format'

interface Props {
  sessionId: string
  onClose: () => void
}

export function Summary({ sessionId, onClose }: Props) {
  // undefined = wird noch geladen, null = Training nicht gefunden
  const data = useLiveQuery(async () => {
    const session = await db.sessions.get(sessionId)
    if (!session) return null
    const entries = await db.entries.where('sessionId').equals(sessionId).toArray()
    const exercises = await db.exercises.where('workout').equals(session.workout).sortBy('position')
    const rows = exercises.flatMap((ex) => {
      const entry = entries.find((e) => e.exerciseId === ex.id && e.done)
      return entry ? [{ id: ex.id, name: ex.name, weight: entry.weight }] : []
    })
    return { session, rows }
  }, [sessionId])

  useEffect(() => {
    if (data === null) onClose()
  }, [data, onClose])

  // Solange das Beenden noch gespeichert wird, gibt es noch keine Endzeit.
  if (!data || data.session.endedAt === null) return null

  const { session, rows } = data
  const endedAt = session.endedAt ?? session.startedAt

  return (
    <main className="screen screen--summary">
      <header className="summary__head">
        <div className="summary__mark" aria-hidden="true">
          <Check size={26} strokeWidth={1.5} />
        </div>
        <p className="accent-label">
          {WORKOUT_NAMES[session.workout]} · {formatLongDate(session.startedAt)}
        </p>
        <h1>Geschafft</h1>
      </header>

      <section className="summary__time">
        <p className="summary__clock num">{formatClock(endedAt - session.startedAt)}</p>
        <p className="sub">Trainingsdauer</p>
      </section>

      <ul className="summary__list">
        {rows.map((row) => (
          <li key={row.id}>
            <span>{row.name}</span>
            <span className="num">{formatKg(row.weight)} kg</span>
          </li>
        ))}
      </ul>

      <button className="btn btn--primary summary__close" onClick={onClose}>
        Fertig
      </button>
    </main>
  )
}
