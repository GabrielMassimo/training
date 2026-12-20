import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Download, Dumbbell } from 'lucide-react'
import { db, isActive, WORKOUT_NAMES, type WorkoutId } from '../db'
import { saveBackup } from '../backup'
import {
  formatLastTime,
  formatLongDate,
  formatMinutes,
  formatShortDate,
  startOfWeek,
} from '../format'
import { WEEK_GOAL } from '../queries'
import { BodyWeightCard } from '../BodyWeightCard'
import { StreakCard } from '../StreakCard'

interface Props {
  onStart: (workout: WorkoutId) => void
  onOpenSession: (sessionId: string) => void
}

export function Home({ onStart, onOpenSession }: Props) {
  const sessions = useLiveQuery(() => db.sessions.orderBy('startedAt').reverse().toArray(), [])
  const counts = useLiveQuery(async () => {
    const all = (await db.exercises.toArray()).filter(isActive)
    const count = (w: WorkoutId) => all.filter((e) => e.workout === w).length
    return { upper: count('upper'), lower: count('lower') }
  }, [])

  const [backupNote, setBackupNote] = useState('')

  const backup = async () => {
    try {
      const result = await saveBackup()
      if (result === 'shared') setBackupNote('Sicherung erstellt.')
      if (result === 'downloaded') setBackupNote('Sicherung liegt im Download-Ordner.')
    } catch (error) {
      console.error(error)
      setBackupNote('Sicherung hat nicht geklappt. Versuch es noch einmal.')
    }
  }

  if (!sessions || !counts) return null

  const now = Date.now()
  const finished = sessions.filter((s) => s.endedAt !== null)
  const thisWeek = finished.filter((s) => s.startedAt >= startOfWeek(now)).length
  const next: WorkoutId = finished[0]?.workout === 'upper' ? 'lower' : 'upper'
  const other: WorkoutId = next === 'upper' ? 'lower' : 'upper'

  const subtitle = (w: WorkoutId) => {
    const last = finished.find((s) => s.workout === w)
    const when = last ? `zuletzt ${formatLastTime(last.startedAt, now)}` : 'noch nie trainiert'
    return `${counts[w] === 1 ? '1 Übung' : `${counts[w]} Übungen`} · ${when}`
  }

  return (
    <main className="screen screen--tabs">
      <header className="home-head">
        <p className="sub">{formatLongDate(now)}</p>
        <h1>Bereit fürs Training</h1>
      </header>

      <section className="week" aria-label="Wochenziel">
        <div className="week__row">
          <span>Diese Woche</span>
          <span className="num">
            {thisWeek} von {WEEK_GOAL}
          </span>
        </div>
        <div className="week__bars" aria-hidden="true">
          {Array.from({ length: WEEK_GOAL }, (_, i) => (
            <span key={i} className={i < thisWeek ? 'week__bar is-on' : 'week__bar'} />
          ))}
        </div>
      </section>

      <StreakCard />

      <section className="card">
        <div className="card__head">
          <div>
            <p className="accent-label">Als Nächstes dran</p>
            <h2>{WORKOUT_NAMES[next]}</h2>
            <p className="sub">{subtitle(next)}</p>
          </div>
          <Dumbbell size={22} strokeWidth={1.5} aria-hidden="true" />
        </div>
        <button
          className="btn btn--primary"
          onClick={() => onStart(next)}
          disabled={counts[next] === 0}
        >
          Workout starten
        </button>
      </section>

      <section className="card card--row">
        <div>
          <h3>{WORKOUT_NAMES[other]}</h3>
          <p className="sub">{subtitle(other)}</p>
        </div>
        <button
          className="btn btn--quiet"
          onClick={() => onStart(other)}
          disabled={counts[other] === 0}
          aria-label={`${WORKOUT_NAMES[other]} starten`}
        >
          Starten
        </button>
      </section>

      <BodyWeightCard />

      {finished.length > 0 && (
        <section className="recent">
          <h3 className="section-title">Letzte Trainings</h3>
          <ul>
            {finished.slice(0, 3).map((s) => (
              <li key={s.id}>
                <button className="recent__row" onClick={() => onOpenSession(s.id)}>
                  <span>
                    {formatShortDate(s.startedAt)} · {WORKOUT_NAMES[s.workout]}
                  </span>
                  <span className="num">
                    {formatMinutes((s.endedAt ?? s.startedAt) - s.startedAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="home-foot">
        <button className="btn btn--text" onClick={backup}>
          <Download size={16} strokeWidth={1.5} aria-hidden="true" />
          Daten sichern
        </button>
        <p className="sub" role="status">
          {backupNote}
        </p>
      </footer>
    </main>
  )
}
