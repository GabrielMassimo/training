import { db, type Session, type Vacation } from './db'
import { addDays, startOfWeek } from './format'
import { WEEK_GOAL } from './queries'

/*
 * Serie und Punkte. Nichts davon wird gespeichert: Beides wird jedes Mal aus den
 * Trainings und den Urlauben berechnet. Wird ein Training gelöscht, stimmt es sofort wieder.
 */

/** Ab so vielen Trainings zählt eine Woche (Montag bis Sonntag) für die Serie. */
export const STREAK_MIN = 2
/** Punkte für jedes Training */
export const POINTS_TRAINING = 10
/** Dazu für jede Woche, die die Serie vor dieser Woche schon gedauert hat */
export const POINTS_PER_WEEK = 2
/** Mehr als das gibt es für die Länge der Serie nicht dazu */
export const POINTS_WEEKS_MAX = 20
/** Extra für das Training, mit dem das Wochenziel erreicht ist */
export const POINTS_GOAL = 10

export interface Streak {
  /** Wochen in Folge. Die laufende Woche zählt mit, sobald sie genug Trainings hat. */
  weeks: number
  /** Trainings, seit die Serie zuletzt gerissen ist */
  trainings: number
  /** Alle Punkte seit dem ersten Training */
  points: number
  /** Die längste Serie bisher, in Wochen */
  bestWeeks: number
  /** Trainings, die der laufenden Woche noch fehlen, damit sie zählt. 0 = sie zählt schon. */
  missing: number
  /** true = die laufende Woche liegt im Urlaub und kann die Serie nicht reißen lassen */
  weekIsFree: boolean
  /** Der Urlaub, der gerade läuft */
  vacation: Vacation | null
  /** Punkte je Training, nach Kennung des Trainings */
  pointsOf: Map<string, number>
}

/**
 * Rechnet Serie und Punkte aus.
 *
 * - Eine Woche zählt ab STREAK_MIN Trainings.
 * - Eine Woche mit weniger Trainings lässt die Serie reißen. Ausnahmen: die laufende Woche
 *   (sie ist noch nicht vorbei) und Wochen, die ganz oder teilweise im Urlaub liegen.
 * - Punkte: POINTS_TRAINING je Training, dazu POINTS_PER_WEEK für jede Woche, die die Serie
 *   vor dieser Woche schon gedauert hat (höchstens POINTS_WEEKS_MAX), und POINTS_GOAL für
 *   das Training, mit dem das Wochenziel erreicht ist.
 */
export function computeStreak(sessions: Session[], vacations: Vacation[], now: number): Streak {
  const finished = sessions
    .filter((s) => s.endedAt !== null)
    .sort((a, b) => a.startedAt - b.startedAt)
  const isFree = (start: number, next: number) =>
    vacations.some((v) => v.startedAt < next && (v.endedAt ?? now) >= start)

  const pointsOf = new Map<string, number>()
  let weeks = 0
  let trainings = 0
  let points = 0
  let bestWeeks = 0
  let thisWeekCount = 0

  if (finished.length > 0) {
    const last = startOfWeek(now)
    let i = 0
    for (let start = startOfWeek(finished[0].startedAt); start <= last; start = addDays(start, 7)) {
      const next = addDays(start, 7)
      const inWeek: Session[] = []
      while (i < finished.length && finished[i].startedAt < next) inWeek.push(finished[i++])

      // Die Länge der Serie vor dieser Woche gilt für alle Trainings der Woche.
      // So ändern sich die Punkte eines Trainings nicht mehr, wenn das nächste dazukommt.
      const bonus = Math.min(POINTS_WEEKS_MAX, weeks * POINTS_PER_WEEK)
      inWeek.forEach((session, n) => {
        const earned = POINTS_TRAINING + bonus + (n + 1 === WEEK_GOAL ? POINTS_GOAL : 0)
        pointsOf.set(session.id, earned)
        points += earned
      })

      const running = next > now
      if (inWeek.length >= STREAK_MIN) {
        weeks += 1
        trainings += inWeek.length
        bestWeeks = Math.max(bestWeeks, weeks)
      } else if (running || isFree(start, next)) {
        trainings += inWeek.length
      } else {
        weeks = 0
        trainings = 0
      }
      if (running) thisWeekCount = inWeek.length
    }
  }

  const weekStart = startOfWeek(now)
  return {
    weeks,
    trainings,
    points,
    bestWeeks,
    missing: Math.max(0, STREAK_MIN - thisWeekCount),
    weekIsFree: isFree(weekStart, addDays(weekStart, 7)),
    vacation: vacations.find((v) => v.endedAt === null) ?? null,
    pointsOf,
  }
}

/** Serie und Punkte zum jetzigen Zeitpunkt. */
export async function loadStreak(now: number = Date.now()): Promise<Streak> {
  const [sessions, vacations] = await Promise.all([db.sessions.toArray(), db.vacations.toArray()])
  return computeStreak(sessions, vacations, now)
}
