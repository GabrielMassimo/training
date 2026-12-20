import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { endVacation, startVacation } from './actions'
import { formatCount, formatDay, startOfWeek } from './format'
import { WEEK_GOAL } from './queries'
import {
  loadStreak,
  POINTS_GOAL,
  POINTS_PER_WEEK,
  POINTS_TRAINING,
  POINTS_WEEKS_MAX,
  STREAK_MIN,
  type Streak,
} from './streak'

const trainingsText = (n: number) => (n === 1 ? '1 Training' : `${n} Trainings`)
const weeksText = (n: number) => (n === 1 ? '1 Woche' : `${n} Wochen`)

/** Kurzer Hinweis über dem Titel: Urlaub, oder was der Woche noch fehlt. */
function noteOf(streak: Streak): string | null {
  if (streak.vacation) return `Urlaub seit ${formatDay(streak.vacation.startedAt)}`
  if (streak.weeks > 0 && streak.missing > 0 && !streak.weekIsFree) {
    return `Noch ${trainingsText(streak.missing)} bis Sonntag`
  }
  return null
}

/** Ein Satz dazu, wie es um die laufende Woche steht. */
function statusOf(streak: Streak): string {
  if (streak.vacation) return 'Im Urlaub reißt die Serie nicht.'
  if (streak.missing === 0) return 'Diese Woche zählt schon.'
  const missing =
    streak.missing === 1 ? 'fehlt noch 1 Training' : `fehlen noch ${streak.missing} Trainings`
  if (streak.weekIsFree) return `Diese Woche ${missing}. Wegen des Urlaubs reißt die Serie nicht.`
  if (streak.weeks > 0) return `Diese Woche ${missing}, sonst beginnt die Serie von vorn.`
  return `Diese Woche ${missing}, dann beginnt deine Serie.`
}

/**
 * Karte auf dem Startbildschirm: Wochen und Trainings in Folge und die gesammelten Punkte.
 * Aufgeklappt stehen dort die Regeln und der Schalter für den Urlaub.
 */
export function StreakCard() {
  // Mit einer neuen Woche wird neu gerechnet, auch wenn sich an den Daten nichts geändert hat.
  const week = startOfWeek(Date.now())
  const streak = useLiveQuery(() => loadStreak(), [week])
  const [open, setOpen] = useState(false)

  if (!streak) return null

  const note = noteOf(streak)

  return (
    <section className="card streak">
      <div className="streak__head">
        <div>
          {note && <p className="accent-label">{note}</p>}
          <h3>Serie</h3>
        </div>
        <button
          className="btn btn--quiet"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={open ? 'Serie schließen' : 'Serie ansehen'}
        >
          {open ? 'Schließen' : 'Ansehen'}
        </button>
      </div>

      <div className="streak__figures">
        <p className="streak__figure">
          <span className="streak__value num">{formatCount(streak.weeks)}</span>
          <span className="streak__label">{streak.weeks === 1 ? 'Woche' : 'Wochen'}</span>
        </p>
        <p className="streak__figure">
          <span className="streak__value num">{formatCount(streak.trainings)}</span>
          <span className="streak__label">{streak.trainings === 1 ? 'Training' : 'Trainings'}</span>
        </p>
        <p className="streak__figure">
          <span className="streak__value num">{formatCount(streak.points)}</span>
          <span className="streak__label">{streak.points === 1 ? 'Punkt' : 'Punkte'}</span>
        </p>
      </div>

      {open && (
        <div className="streak__more">
          <p>{statusOf(streak)}</p>

          <div>
            <p className="streak__title">So zählt es</p>
            <ul className="streak__rules">
              <li>
                Die Serie zählt Wochen und Trainings in Folge. Eine Woche zählt ab {STREAK_MIN}{' '}
                Trainings.
              </li>
              <li>
                Jedes Training bringt {POINTS_TRAINING} Punkte, dazu {POINTS_PER_WEEK} für jede Woche
                deiner Serie (höchstens {POINTS_WEEKS_MAX}).
              </li>
              <li>
                Das Wochenziel von {WEEK_GOAL} Trainings bringt {POINTS_GOAL} Punkte extra.
              </li>
              {streak.bestWeeks > 0 && <li>Deine längste Serie: {weeksText(streak.bestWeeks)}.</li>}
            </ul>
          </div>

          <div className="card__actions">
            {streak.vacation ? (
              <button className="btn btn--outline" onClick={() => void endVacation()}>
                Urlaub beenden
              </button>
            ) : (
              <button className="btn btn--outline" onClick={() => void startVacation()}>
                Urlaub beginnen
              </button>
            )}
            <p className="sub streak__hint">
              {streak.vacation
                ? 'Der Urlaub endet auch von selbst mit deinem nächsten Training.'
                : 'Im Urlaub reißt die Serie nicht. Er endet mit deinem nächsten Training.'}
            </p>
          </div>
        </div>
      )}
    </section>
  )
}
