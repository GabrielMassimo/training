import Dexie, { type EntityTable } from 'dexie'
import { EARLIER_WEIGHTS, seedExercises } from './seed'

export type WorkoutId = 'upper' | 'lower'

export const WORKOUT_NAMES: Record<WorkoutId, string> = {
  upper: 'Oberkörper',
  lower: 'Unterkörper',
}

export interface Exercise {
  id: string
  workout: WorkoutId
  name: string
  /** Reihenfolge innerhalb des Workouts */
  position: number
  /** Zuletzt trainiertes Gewicht in kg. null = noch nie eingetragen. */
  weight: number | null
  /** Schrittweite für Plus/Minus in kg */
  step: number
  /** Bis zu drei Kernpunkte zur Ausführung */
  tips: string[]
  /** Geräte-Einstellung, z. B. "Einstellung 6" */
  setting?: string
  /** Gewichte von vor der App, das älteste zuerst. Ohne Datum, nur für die Statistik. */
  earlier?: number[]
  updatedAt: number
}

export interface Session {
  id: string
  workout: WorkoutId
  startedAt: number
  /** null = Workout läuft noch */
  endedAt: number | null
  updatedAt: number
}

export interface Entry {
  id: string
  sessionId: string
  exerciseId: string
  weight: number
  /** false = Gewicht schon eingestellt, Übung aber noch nicht abgehakt */
  done: boolean
  doneAt: number | null
  updatedAt: number
}

/** Ein Eintrag des Körpergewichts. Pro Tag gibt es höchstens einen. */
export interface BodyWeight {
  id: string
  /** Zeitpunkt der Eingabe */
  measuredAt: number
  weight: number
  updatedAt: number
}

export const db = new Dexie('training') as Dexie & {
  exercises: EntityTable<Exercise, 'id'>
  sessions: EntityTable<Session, 'id'>
  entries: EntityTable<Entry, 'id'>
  bodyWeights: EntityTable<BodyWeight, 'id'>
}

db.version(1).stores({
  exercises: 'id, workout',
  sessions: 'id, startedAt',
  entries: 'id, sessionId, exerciseId, [sessionId+exerciseId]',
})

// Version 2: Gewichte von vor der App als Startpunkte der Statistik.
// Die Tabellen bleiben gleich. Übungen, die es schon gibt, bekommen das neue Feld.
db.version(2).upgrade((tx) =>
  tx
    .table('exercises')
    .toCollection()
    .modify((exercise: Exercise) => {
      const earlier = EARLIER_WEIGHTS[exercise.id]
      if (earlier && exercise.earlier === undefined) {
        exercise.earlier = earlier
        exercise.updatedAt = Date.now()
      }
    }),
)

// Version 3: Körpergewicht als eigene Tabelle.
db.version(3).stores({
  bodyWeights: 'id, measuredAt',
})

// Läuft nur ein einziges Mal: wenn die Datenbank auf dem Gerät neu angelegt wird.
db.on('populate', (tx) => {
  tx.table('exercises').bulkAdd(seedExercises(Date.now()))
})
