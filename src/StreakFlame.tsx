import { useState } from 'react'
import { endVacation, startVacation } from './actions'
import { Dialog } from './Dialog'
import { formatCount, formatDay } from './format'
import { WEEK_GOAL } from './queries'
import {
  POINTS_GOAL,
  POINTS_PER_WEEK,
  POINTS_TRAINING,
  POINTS_WEEKS_MAX,
  STREAK_MIN,
  type Streak,
} from './streak'

const trainingsText = (n: number) => (n === 1 ? '1 Training' : `${formatCount(n)} Trainings`)
const weeksText = (n: number) => (n === 1 ? '1 Woche' : `${formatCount(n)} Wochen`)

/**
 * Kurzer Hinweis zur Serie für den Startbildschirm: Urlaub, oder was der Woche noch fehlt.
 * null = es gibt nichts zu sagen.
 */
export function streakNote(streak: Streak): string | null {
  if (streak.vacation) return `Urlaub seit ${formatDay(streak.vacation.startedAt)}`
  if (streak.weeks > 0 && streak.missing > 0 && !streak.weekIsFree) {
    return `Serie: noch ${trainingsText(streak.missing)} bis Sonntag`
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

/** Die Flamme als Zeichnung. Ihr Orange gehört allein der Serie. */
/** Die Flamme der Serie. Ihr Orange kommt sonst nirgends in der App vor. */
export function Flame() {
  return (
    <svg viewBox="0 0 24 32" aria-hidden="true">
      <path
        className="wn-flame__body"
        d="M11.5.8c1.4 7.5-6.1 9.5-6.5 16.4C3.2 15.7 3.7 13 3.7 13 1.5 16 .3 19.3 1.2 23 2.4 28 6.7 31.3 12 31.3c6.1 0 10.9-4.9 10.9-11 0-5.8-3.1-9.8-5.1-12.1.1 3-.6 5-2 6.6C17 8.6 14.5 3.7 11.5.8Z"
      />
      <path
        className="wn-flame__core"
        d="M12.5 15.2c-.2 4.3-5.4 6.7-5.4 11 0 2.8 2.3 5.2 5 5.2s5-2.2 5-5.1c0-3.9-3.4-5.1-4.6-11.1Z"
      />
    </svg>
  )
}

interface Props {
  streak: Streak
  /** Beendete Trainings der laufenden Woche */
  weekCount: number
}

/**
 * Flamme mit der Zahl der Trainings in Folge, oben rechts im Bildkopf des Startbildschirms.
 * Ein Tipp öffnet das Fenster mit allem zur Serie: Wochen in Folge, Punkte,
 * die Regeln und der Schalter für den Urlaub.
 */
export function StreakFlame({ streak, weekCount }: Props) {
  const [open, setOpen] = useState(false)
  // Neben der Flamme steht nur die Zahl der Trainings, ohne Wort (Wunsch des Besitzers).
  // Was sie bedeutet, sagen das Fenster und der Text für die Vorlesefunktion.
  const trainings = trainingsText(streak.trainings)

  return (
    <>
      <button
        type="button"
        className="wn-fire"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`Serie ansehen, ${trainings} in Folge${streak.vacation ? ', im Urlaub' : ''}`}
      >
        <Flame />
        {formatCount(streak.trainings)}
      </button>

      {open && (
        <Dialog title={trainings} eyebrow="Serie" onClose={() => setOpen(false)}>
          <dl className="wn-rows">
            <div>
              <dt>Wochen in Folge</dt>
              <dd>{formatCount(streak.weeks)}</dd>
            </div>
            <div>
              <dt>Punkte</dt>
              <dd>{formatCount(streak.points)}</dd>
            </div>
            <div>
              <dt>Diese Woche</dt>
              <dd>
                {weekCount} von {WEEK_GOAL}
              </dd>
            </div>
            {streak.bestWeeks > 0 && (
              <div>
                <dt>Längste Serie</dt>
                <dd>{weeksText(streak.bestWeeks)}</dd>
              </div>
            )}
            {streak.vacation && (
              <div>
                <dt>Urlaub</dt>
                <dd>seit {formatDay(streak.vacation.startedAt)}</dd>
              </div>
            )}
          </dl>

          <p>{statusOf(streak)}</p>

          <h3>So zählt es</h3>
          <ul className="wn-rules">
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
          </ul>

          <div className="wn-dialog__actions">
            {streak.vacation ? (
              <button type="button" className="wn-secondary" onClick={() => void endVacation()}>
                Urlaub beenden
              </button>
            ) : (
              <button type="button" className="wn-secondary" onClick={() => void startVacation()}>
                Urlaub beginnen
              </button>
            )}
            <p className="wn-hint">
              {streak.vacation
                ? 'Der Urlaub endet auch von selbst mit deinem nächsten Training.'
                : 'Im Urlaub reißt die Serie nicht. Er endet mit deinem nächsten Training.'}
            </p>
          </div>
        </Dialog>
      )}
    </>
  )
}
