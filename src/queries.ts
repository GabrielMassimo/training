import {
  db,
  isActive,
  type BodyWeight,
  type Exercise,
  type Session,
  type StretchRound,
  type Unit,
  type WorkoutId,
} from './db'
import { addDays, startOfWeek } from './format'

/** Angestrebte Trainings pro Woche */
export const WEEK_GOAL = 3

/** Nach so vielen Tagen ohne Eintrag erinnert der Startbildschirm ans Wiegen. */
export const WEIGH_EVERY_DAYS = 7

/** So viele Wochen zeigt die Statistik, die laufende eingeschlossen. */
const STAT_WEEKS = 8
/** So viele Trainings zeigt das Diagramm der Trainingsdauer höchstens. */
const STAT_DURATIONS = 12

export interface SessionRow {
  id: string
  name: string
  /** Gewicht in kg oder Wiederholungen, je nach unit */
  weight: number
  unit: Unit
  /** Der bisherige Bestwert, den dieses Training übertroffen hat. null = kein neuer Bestwert. */
  beaten: number | null
}

export interface SessionDetails {
  session: Session
  rows: SessionRow[]
}

/**
 * Der höchste Wert jeder Übung vor einem Training. Es zählen alle beendeten Trainings davor
 * und die Gewichte von vor der App. Übungen ohne früheren Wert fehlen in der Liste.
 */
async function bestBefore(session: Session, exercises: Exercise[]): Promise<Map<string, number>> {
  const best = new Map<string, number>()
  const note = (id: string, weight: number) => best.set(id, Math.max(best.get(id) ?? weight, weight))

  for (const exercise of exercises) exercise.earlier?.forEach((w) => note(exercise.id, w))

  const before = new Set(
    (await finishedSessions()).filter((s) => s.startedAt < session.startedAt).map((s) => s.id),
  )
  const ids = exercises.map((ex) => ex.id)
  for (const entry of await db.entries.where('exerciseId').anyOf(ids).toArray()) {
    if (entry.done && before.has(entry.sessionId)) note(entry.exerciseId, entry.weight)
  }
  return best
}

/** Ein Training mit seinen erledigten Übungen, in der Reihenfolge des Workouts. null = nicht gefunden. */
export async function loadSession(sessionId: string): Promise<SessionDetails | null> {
  const session = await db.sessions.get(sessionId)
  if (!session) return null
  const entries = (await db.entries.where('sessionId').equals(sessionId).toArray()).filter(
    (e) => e.done,
  )
  const exercises = await db.exercises.bulkGet(entries.map((e) => e.exerciseId))
  const best = await bestBefore(session, exercises.filter((ex) => ex !== undefined))
  const rows = entries
    .map((entry, i) => {
      // Zum ersten Mal trainiert heißt: Es gibt nichts zu übertreffen.
      const before = best.get(entry.exerciseId)
      return {
        id: entry.id,
        name: exercises[i]?.name ?? 'Entfernte Übung',
        position: exercises[i]?.position ?? Number.MAX_SAFE_INTEGER,
        weight: entry.weight,
        unit: exercises[i]?.unit ?? 'kg',
        beaten: before !== undefined && entry.weight > before ? before : null,
      }
    })
    .sort((a, b) => a.position - b.position)
  return { session, rows }
}

export interface HistoryItem {
  session: Session
  /** Anzahl erledigter Übungen */
  count: number
}

/** Wie viele beendete Trainings in der Woche liegen, zu der t gehört. */
export async function countWeek(t: number): Promise<number> {
  const start = startOfWeek(t)
  const end = addDays(start, 7)
  const finished = await finishedSessions()
  return finished.filter((s) => s.startedAt >= start && s.startedAt < end).length
}

/** Alle beendeten Trainings, das neueste zuerst. */
export async function loadHistory(): Promise<HistoryItem[]> {
  const sessions = await db.sessions.orderBy('startedAt').reverse().toArray()
  const entries = await db.entries.toArray()
  const counts = new Map<string, number>()
  for (const entry of entries) {
    if (entry.done) counts.set(entry.sessionId, (counts.get(entry.sessionId) ?? 0) + 1)
  }
  return sessions
    .filter((s) => s.endedAt !== null)
    .map((session) => ({ session, count: counts.get(session.id) ?? 0 }))
}

/* Statistik */

export interface WeekCount {
  /** Montag, 0 Uhr */
  start: number
  /** Sonntag derselben Woche */
  end: number
  count: number
}

export interface DurationItem {
  id: string
  workout: WorkoutId
  startedAt: number
  ms: number
}

export interface TrendPoint {
  sessionId: string
  /** Beginn des Trainings */
  t: number
  weight: number
}

/** Gewichtsverlauf einer Übung, das älteste Training zuerst. */
export interface ExerciseTrend {
  id: string
  name: string
  workout: WorkoutId
  unit: Unit
  /** true = die Übung wurde aus dem Workout genommen, ihre Werte sind noch da */
  removed: boolean
  /** Gewichte von vor der App, ohne Datum, das älteste zuerst */
  earlier: number[]
  points: TrendPoint[]
}

export interface Stats {
  /** Anzahl aller beendeten Trainings */
  total: number
  /** Die letzten Wochen, die älteste zuerst, die laufende zuletzt */
  weeks: WeekCount[]
  /** Schnitt der abgeschlossenen Wochen seit dem ersten Training. null = noch keine abgeschlossen. */
  weeklyAverage: number | null
  /** Die letzten Trainings, das älteste zuerst */
  durations: DurationItem[]
  trends: ExerciseTrend[]
}

async function finishedSessions(): Promise<Session[]> {
  return (await db.sessions.orderBy('startedAt').toArray()).filter((s) => s.endedAt !== null)
}

async function loadTrends(finished: Session[]): Promise<ExerciseTrend[]> {
  const startOf = new Map(finished.map((s) => [s.id, s.startedAt]))
  const points = new Map<string, TrendPoint[]>()
  for (const entry of await db.entries.toArray()) {
    const t = startOf.get(entry.sessionId)
    if (!entry.done || t === undefined) continue
    const list = points.get(entry.exerciseId) ?? []
    list.push({ sessionId: entry.sessionId, t, weight: entry.weight })
    points.set(entry.exerciseId, list)
  }
  const order: WorkoutId[] = ['upper', 'lower']
  return (await db.exercises.toArray())
    .filter((ex) => points.has(ex.id) || (ex.earlier?.length ?? 0) > 0)
    .sort(
      (a, b) =>
        order.indexOf(a.workout) - order.indexOf(b.workout) ||
        // Entfernte Übungen stehen am Ende ihres Workouts
        Number(!isActive(a)) - Number(!isActive(b)) ||
        a.position - b.position,
    )
    .map((ex) => ({
      id: ex.id,
      name: ex.name,
      workout: ex.workout,
      unit: ex.unit ?? 'kg',
      removed: !isActive(ex),
      earlier: ex.earlier ?? [],
      points: (points.get(ex.id) ?? []).sort((a, b) => a.t - b.t),
    }))
}

/** Alle Zahlen für den Bereich "Statistik". */
export async function loadStats(): Promise<Stats> {
  const finished = await finishedSessions()
  const thisWeek = startOfWeek(Date.now())

  const weeks: WeekCount[] = []
  for (let back = STAT_WEEKS - 1; back >= 0; back--) {
    const start = addDays(thisWeek, -7 * back)
    const next = addDays(start, 7)
    weeks.push({
      start,
      end: addDays(start, 6),
      count: finished.filter((s) => s.startedAt >= start && s.startedAt < next).length,
    })
  }

  // Die laufende Woche zählt nicht in den Schnitt, sie ist noch nicht vorbei.
  // Wochen vor dem ersten Training zählen auch nicht.
  const firstWeek = finished.length > 0 ? startOfWeek(finished[0].startedAt) : Infinity
  const complete = weeks.slice(0, -1).filter((w) => w.start >= firstWeek)
  const weeklyAverage =
    complete.length > 0 ? complete.reduce((sum, w) => sum + w.count, 0) / complete.length : null

  const durations = finished.slice(-STAT_DURATIONS).map((s) => ({
    id: s.id,
    workout: s.workout,
    startedAt: s.startedAt,
    ms: (s.endedAt ?? s.startedAt) - s.startedAt,
  }))

  return {
    total: finished.length,
    weeks,
    weeklyAverage,
    durations,
    trends: await loadTrends(finished),
  }
}

/** Gewichtsverlauf einer einzelnen Übung. null = es gibt noch keinen Wert für sie. */
export async function loadTrend(exerciseId: string): Promise<ExerciseTrend | null> {
  const trends = await loadTrends(await finishedSessions())
  return trends.find((t) => t.id === exerciseId) ?? null
}

/** Alle Einträge des Körpergewichts, der älteste zuerst. */
export async function loadBodyWeights(): Promise<BodyWeight[]> {
  return db.bodyWeights.orderBy('measuredAt').toArray()
}

/** Die letzte Dehnrunde. null = es wurde noch nie gedehnt. */
export async function loadLastStretch(): Promise<StretchRound | null> {
  return (await db.stretchRounds.orderBy('doneAt').last()) ?? null
}

/** Die Übungen eines Workouts, die gerade dabei sind, in ihrer Reihenfolge. */
export async function loadExercises(workout: WorkoutId): Promise<Exercise[]> {
  const all = await db.exercises.where('workout').equals(workout).sortBy('position')
  return all.filter(isActive)
}
