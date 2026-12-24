import { db, type BreathRound, type Session, type StretchRound, type Vacation } from './db'
import { startOfDay } from './format'
import { countRecords } from './queries'
import { computeStreak } from './streak'
import { nextStage, stageName } from './tree/stages'

/*
 * Punkte lassen den Baum wachsen. Die meisten kommen vom Training (src/streak.ts), ein paar vom Dehnen und
 * Atmen. Wie die Serie werden sie nie gespeichert, sondern jedes Mal aus dem Verlauf berechnet.
 */

/** Punkte für eine Dehnrunde, höchstens einmal am Tag */
export const POINTS_STRETCH = 5
/** Punkte für eine Atemübung, höchstens einmal am Tag */
export const POINTS_BREATH = 3
/** So viele Punkte braucht ein ganzer Trieb. Dazwischen ist der neueste erst halb ausgewachsen. */
export const POINTS_PER_SHOOT = 10

export interface Points {
  training: number
  stretch: number
  breath: number
  total: number
}

/** An wie vielen verschiedenen Tagen das war */
const daysOf = (rounds: { doneAt: number }[]) => new Set(rounds.map((round) => startOfDay(round.doneAt))).size

export function computePoints(
  sessions: Session[],
  vacations: Vacation[],
  stretches: StretchRound[],
  breaths: BreathRound[],
  now: number,
): Points {
  const training = computeStreak(sessions, vacations, now).points
  const stretch = daysOf(stretches) * POINTS_STRETCH
  const breath = daysOf(breaths) * POINTS_BREATH
  return { training, stretch, breath, total: training + stretch + breath }
}

/** Alle Punkte bis jetzt */
export async function loadPoints(now: number = Date.now()): Promise<Points> {
  const [sessions, vacations, stretches, breaths] = await Promise.all([
    db.sessions.toArray(),
    db.vacations.toArray(),
    db.stretchRounds.toArray(),
    db.breathRounds.toArray(),
  ])
  return computePoints(sessions, vacations, stretches, breaths, now)
}

/** Woraus der Baum wächst: die Punkte und je Training mit neuem Bestwert eine Blüte */
export async function loadTree(): Promise<{ points: number; blooms: number }> {
  const [points, blooms] = await Promise.all([loadPoints(), countRecords()])
  return { points: points.total, blooms }
}

/** Wie der Baum mit so vielen Punkten heißt und was bis zur nächsten Stufe fehlt (0 = es gibt keine mehr) */
export function stageOf(points: number): { name: string; upTo: string; missing: number } {
  const shoots = points / POINTS_PER_SHOOT
  const next = nextStage(shoots)
  return { name: stageName(shoots), upTo: next?.upTo ?? '', missing: next ? Math.round(next.missing * POINTS_PER_SHOOT) : 0 }
}
