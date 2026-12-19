import { useLiveQuery } from 'dexie-react-hooks'
import { Dumbbell } from 'lucide-react'
import { db, WORKOUT_NAMES, type WorkoutId } from '../db'
import { startWorkout } from '../actions'
import {
  formatLastTime,
  formatLongDate,
  formatMinutes,
  formatShortDate,
  startOfWeek,
} from '../format'

const WEEK_GOAL = 3

export function Home() {
  const sessions = useLiveQuery(() => db.sessions.orderBy('startedAt').reverse().toArray(), [])
  const counts = useLiveQuery(async () => {
    const all = await db.exercises.toArray()
    const count = (w: WorkoutId) => all.filter((e) => e.workout === w).length
    return { upper: count('upper'), lower: count('lower') }
  }, [])

  if (!sessions || !counts) return null

  const now = Date.now()
  const finished = sessions.filter((s) => s.endedAt !== null)
  const thisWeek = finished.filter((s) => s.startedAt >= startOfWeek(now)).length
  const next: WorkoutId = finished[0]?.workout === 'upper' ? 'lower' : 'upper'
  const other: WorkoutId = next === 'upper' ? 'lower' : 'upper'

  const subtitle = (w: WorkoutId) => {
    const last = finished.find((s) => s.workout === w)
    const when = last ? `zuletzt ${formatLastTime(last.startedAt, now)}` : 'noch nie trainiert'
    return `${counts[w]} Übungen · ${when}`
  }

  return (
    <main className="screen">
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

      <section className="card">
        <div className="card__head">
          <div>
            <p className="accent-label">Als Nächstes dran</p>
            <h2>{WORKOUT_NAMES[next]}</h2>
            <p className="sub">{subtitle(next)}</p>
          </div>
          <Dumbbell size={22} strokeWidth={1.5} aria-hidden="true" />
        </div>
        <button className="btn btn--primary" onClick={() => startWorkout(next)}>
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
          onClick={() => startWorkout(other)}
          aria-label={`${WORKOUT_NAMES[other]} starten`}
        >
          Starten
        </button>
      </section>

      {finished.length > 0 && (
        <section className="recent">
          <h3 className="section-title">Letzte Trainings</h3>
          <ul>
            {finished.slice(0, 3).map((s) => (
              <li key={s.id}>
                <span>
                  {formatShortDate(s.startedAt)} · {WORKOUT_NAMES[s.workout]}
                </span>
                <span className="num">{formatMinutes((s.endedAt ?? s.startedAt) - s.startedAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}
