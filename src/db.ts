import Dexie, { type EntityTable, type Table } from 'dexie'
import { EARLIER_WEIGHTS, seedExercises } from './seed'

export type WorkoutId = 'upper' | 'lower'

export const WORKOUT_NAMES: Record<WorkoutId, string> = {
  upper: 'Oberkörper',
  lower: 'Unterkörper',
}

/** Was bei einer Übung festgehalten wird: Gewicht in kg, Wiederholungen oder gehaltene Sekunden. */
export type Unit = 'kg' | 'reps' | 'sec'

export interface Exercise {
  id: string
  workout: WorkoutId
  name: string
  /** Reihenfolge innerhalb des Workouts */
  position: number
  /** Zuletzt trainierter Wert: Gewicht in kg, Wiederholungen oder Sekunden (siehe unit). null = noch nie eingetragen. */
  weight: number | null
  /** Schrittweite für Plus/Minus in kg. Bei Wiederholungen immer 1, bei Sekunden immer 5. */
  step: number
  /** Bis zu drei Kernpunkte zur Ausführung */
  tips: string[]
  /** Geräte-Einstellung, z. B. "Einstellung 6" */
  setting?: string
  /** Gewichte von vor der App, das älteste zuerst. Ohne Datum, nur für die Statistik. */
  earlier?: number[]
  /** Was festgehalten wird. Fehlt bei den meisten Übungen und heißt dann kg. */
  unit?: Unit
  /** Zeitpunkt, zu dem die Übung aus dem Workout genommen wurde. Ihre Werte bleiben erhalten. */
  removedAt?: number | null
  updatedAt: number
}

/** true = die Übung gehört gerade zu einem Workout (wurde nicht entfernt) */
export const isActive = (exercise: Exercise) => !exercise.removedAt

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
  /** Gewicht in kg, Wiederholungen oder Sekunden, je nach Übung */
  weight: number
  /** Gezählte Sätze. Fehlt, wenn niemand mitgezählt hat. */
  sets?: number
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

/** Ein Urlaub: In dieser Zeit reißt die Serie nicht. Es läuft höchstens einer. */
export interface Vacation {
  id: string
  startedAt: number
  /** null = läuft noch */
  endedAt: number | null
  updatedAt: number
}

/** Eine zu Ende gebrachte Dehnrunde. Sie zählt nicht für Serie und Wochenziel, bringt dem Baum aber Punkte. */
export interface StretchRound {
  id: string
  /** Zeitpunkt, an dem die Runde zu Ende war */
  doneAt: number
  /** Wirklich gedehnte Zeit in Sekunden, ohne Einrichten und ohne Übersprungenes */
  seconds: number
  /** Welche Runde es war (PLANS in src/stretching.ts). Fehlt bei Runden von vor der Auswahl. */
  plan?: string
  updatedAt: number
}

/** Eine zu Ende gebrachte Atemübung. Auch sie zählt nur für den Baum. */
export interface BreathRound {
  id: string
  /** Zeitpunkt, an dem die Übung zu Ende war */
  doneAt: number
  /** Welche Übung es war (BREATHS in src/breathing.ts) */
  breath: string
  updatedAt: number
}

export const db = new Dexie('training') as Dexie & {
  exercises: EntityTable<Exercise, 'id'>
  sessions: EntityTable<Session, 'id'>
  entries: EntityTable<Entry, 'id'>
  bodyWeights: EntityTable<BodyWeight, 'id'>
  vacations: EntityTable<Vacation, 'id'>
  stretchRounds: EntityTable<StretchRound, 'id'>
  breathRounds: EntityTable<BreathRound, 'id'>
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

// Version 4: Zwei Startübungen waren anders gemeint, als sie hießen.
// - „Bankdrücken" war Schrägbankdrücken. Die Übung zieht mit allen Werten dorthin um.
//   Bankdrücken auf der flachen Bank steht seitdem nur noch im Repertoire.
// - „Rückenstrecker" waren Hyperextensions (am schrägen Polster, Gewicht vor der Brust).
//   Die Übung zieht mit allen Werten dorthin um. Der Rückenstrecker am Gerät bleibt
//   als eigene Übung ohne Wert am Ende des Workouts.
// Namen und Tipps, die jemand selbst geändert hat, bleiben stehen.
// Die Texte stehen absichtlich fest hier und kommen nicht aus src/seed.ts:
// Was diese Version tut, darf sich später nicht mehr ändern.
interface Renamed {
  id: string
  name: string
  tips: string[]
}

const MOVED_IN_V4: { from: Renamed; to: Renamed }[] = [
  {
    from: {
      id: 'bankdruecken',
      name: 'Bankdrücken',
      tips: [
        'Schulterblätter zusammen, fest auf die Bank',
        'Füße fest am Boden',
        'Kontrolliert zur Brustmitte senken',
      ],
    },
    to: {
      id: 'schraegbankdruecken',
      name: 'Schrägbankdrücken',
      tips: [
        'Schulterblätter zusammen, fest auf die Bank',
        'Füße fest am Boden',
        'Kontrolliert zur oberen Brust senken',
      ],
    },
  },
  {
    from: {
      id: 'rueckenstrecker',
      name: 'Rückenstrecker',
      tips: ['Rücken gerade halten', 'Langsam aufrichten, nicht überstrecken', 'Ohne Schwung arbeiten'],
    },
    to: {
      id: 'hyperextensions',
      name: 'Hyperextensions',
      tips: [
        'Polster knapp unter der Hüfte, Gewicht an die Brust',
        'Mit geradem Rücken absenken',
        'Nur bis zur geraden Linie aufrichten, nicht überstrecken',
      ],
    },
  },
]

db.version(4).upgrade(async (tx) => {
  const exercises = tx.table('exercises') as Table<Exercise, string>
  const entries = tx.table('entries') as Table<Entry, string>
  const now = Date.now()
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

  for (const { from, to } of MOVED_IN_V4) {
    const old = await exercises.get(from.id)
    if (!old) continue

    // Gibt es die Zielübung schon (zum Beispiel aus dem Repertoire hinzugefügt) und hat sie
    // eigene Werte, bleibt alles, wie es ist. Ohne Werte macht sie Platz.
    const target = await exercises.get(to.id)
    if (target) {
      const used =
        target.weight !== null || (await entries.where('exerciseId').equals(to.id).count()) > 0
      if (used) continue
      await exercises.delete(to.id)
    }

    const earlier = old.earlier ?? EARLIER_WEIGHTS[to.id]
    await exercises.delete(from.id)
    await exercises.add({
      ...old,
      id: to.id,
      name: old.name === from.name ? to.name : old.name,
      tips: same(old.tips, from.tips) ? to.tips : old.tips,
      ...(earlier ? { earlier } : {}),
      updatedAt: now,
    })
    await entries.where('exerciseId').equals(from.id).modify({ exerciseId: to.id, updatedAt: now })

    // Der Rückenstrecker am Gerät bleibt im Workout, als neue Übung ohne Wert am Ende.
    if (from.id === 'rueckenstrecker' && isActive(old)) {
      const inWorkout = await exercises.where('workout').equals(old.workout).toArray()
      await exercises.add({
        id: 'rueckenstrecker',
        workout: old.workout,
        name: 'Rückenstrecker',
        position: inWorkout.reduce((max, e) => Math.max(max, e.position), -1) + 1,
        weight: null,
        step: 2.5,
        tips: [
          'Polster auf Höhe der Schulterblätter',
          'Mit geradem Rücken nach hinten drücken',
          'Langsam zurück, Gewicht nicht absetzen',
        ],
        updatedAt: now,
      })
    }
  }
})

// Version 5: Urlaube als eigene Tabelle. Sie halten die Serie am Leben (src/streak.ts).
db.version(5).stores({
  vacations: 'id, startedAt',
})

// Version 6: Dehnrunden als eigene Tabelle (src/stretching.ts). Getrennt von den Trainings.
db.version(6).stores({
  stretchRounds: 'id, doneAt',
})

// Version 7: Atemübungen als eigene Tabelle (src/breathing.ts). Vorher wurden sie nicht festgehalten.
db.version(7).stores({
  breathRounds: 'id, doneAt',
})

// Läuft nur ein einziges Mal: wenn die Datenbank auf dem Gerät neu angelegt wird.
db.on('populate', (tx) => {
  tx.table('exercises').bulkAdd(seedExercises(Date.now()))
})
