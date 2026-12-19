import { db, type Entry, type Exercise, type Session, type WorkoutId } from './db'
import { newId, roundKg, startOfDay } from './format'

/** Wählbare Schrittweiten für Plus/Minus in kg */
export const STEPS = [0.5, 1, 2.5, 5]

export async function startWorkout(workout: WorkoutId): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.sessions, async () => {
    const running = await db.sessions.filter((s) => s.endedAt === null).first()
    if (running) return
    await db.sessions.add({ id: newId(), workout, startedAt: now, endedAt: null, updatedAt: now })
  })
}

interface EntryChange {
  weight?: number
  done?: boolean
}

/**
 * Legt den Eintrag einer Übung im laufenden Workout an oder ändert ihn.
 * Die Änderung wird erst in der Datenbank-Transaktion berechnet, also immer aus dem
 * aktuell gespeicherten Stand. So geht bei schnellem Tippen kein Schritt verloren.
 * Gibt false zurück, wenn die Übung noch gar kein Gewicht hat.
 */
async function saveEntry(
  session: Session,
  exercise: Exercise,
  change: (current: Entry | undefined) => EntryChange,
): Promise<boolean> {
  const now = Date.now()
  return db.transaction('rw', db.entries, async () => {
    const existing = await db.entries
      .where('[sessionId+exerciseId]')
      .equals([session.id, exercise.id])
      .first()
    const next = change(existing)
    const weight = next.weight ?? existing?.weight ?? exercise.weight
    if (weight === null) return false
    const done = next.done ?? existing?.done ?? false
    const doneAt = done ? (existing?.doneAt ?? now) : null
    if (existing) {
      await db.entries.update(existing.id, { weight, done, doneAt, updatedAt: now })
    } else {
      await db.entries.add({
        id: newId(),
        sessionId: session.id,
        exerciseId: exercise.id,
        weight,
        done,
        doneAt,
        updatedAt: now,
      })
    }
    return true
  })
}

/** Setzt das Gewicht auf einen festen Wert (direkte Eingabe). */
export const setWeight = (session: Session, exercise: Exercise, weight: number) =>
  saveEntry(session, exercise, () => ({ weight }))

/** Erhöht oder verringert das Gewicht um delta kg (Plus/Minus). */
export const adjustWeight = (session: Session, exercise: Exercise, delta: number) =>
  saveEntry(session, exercise, (current) => ({
    weight: Math.max(0, roundKg((current?.weight ?? exercise.weight ?? 0) + delta)),
  }))

/** Hakt die Übung ab oder nimmt den Haken zurück. Das Gewicht bleibt, wie es gespeichert ist. */
export const setDone = (session: Session, exercise: Exercise, done: boolean) =>
  saveEntry(session, exercise, () => ({ done }))

/** Wechselt zur nächsten Schrittweite und merkt sie sich für diese Übung. */
export async function cycleStep(exercise: Exercise): Promise<void> {
  const next = STEPS[(STEPS.indexOf(exercise.step) + 1) % STEPS.length]
  await db.exercises.update(exercise.id, { step: next, updatedAt: Date.now() })
}

/** Beendet das Workout: erledigte Gewichte werden zum neuen "letzten Gewicht". */
export async function finishWorkout(session: Session): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.sessions, db.entries, db.exercises, async () => {
    const entries = await db.entries.where('sessionId').equals(session.id).toArray()
    for (const entry of entries) {
      if (entry.done) {
        await db.exercises.update(entry.exerciseId, { weight: entry.weight, updatedAt: now })
      } else {
        await db.entries.delete(entry.id)
      }
    }
    await db.sessions.update(session.id, { endedAt: now, updatedAt: now })
  })
}

/**
 * Löscht ein beendetes Training endgültig.
 * Das "letzte Gewicht" der betroffenen Übungen wird danach aus dem jüngsten
 * verbleibenden Training neu bestimmt. Gibt es keines mehr, bleibt es, wie es ist.
 */
export async function deleteSession(sessionId: string): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.sessions, db.entries, db.exercises, async () => {
    const removed = await db.entries.where('sessionId').equals(sessionId).toArray()
    await db.entries.where('sessionId').equals(sessionId).delete()
    await db.sessions.delete(sessionId)

    const finished = (await db.sessions.toArray()).filter((s) => s.endedAt !== null)
    const startOf = new Map(finished.map((s) => [s.id, s.startedAt]))
    const affected = new Set(removed.filter((e) => e.done).map((e) => e.exerciseId))

    for (const exerciseId of affected) {
      const rest = await db.entries.where('exerciseId').equals(exerciseId).toArray()
      const latest = rest
        .filter((e) => e.done && startOf.has(e.sessionId))
        .sort((a, b) => (startOf.get(b.sessionId) ?? 0) - (startOf.get(a.sessionId) ?? 0))[0]
      if (latest) await db.exercises.update(exerciseId, { weight: latest.weight, updatedAt: now })
    }
  })
}

export async function discardWorkout(session: Session): Promise<void> {
  await db.transaction('rw', db.sessions, db.entries, async () => {
    await db.entries.where('sessionId').equals(session.id).delete()
    await db.sessions.delete(session.id)
  })
}

/**
 * Trägt das Körpergewicht für heute ein. Gibt es heute schon einen Eintrag,
 * wird er ersetzt: pro Tag zählt der letzte Wert.
 */
export async function saveBodyWeight(weight: number): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.bodyWeights, async () => {
    const today = await db.bodyWeights.where('measuredAt').aboveOrEqual(startOfDay(now)).first()
    if (today) {
      await db.bodyWeights.update(today.id, { weight, measuredAt: now, updatedAt: now })
    } else {
      await db.bodyWeights.add({ id: newId(), measuredAt: now, weight, updatedAt: now })
    }
  })
}

export async function deleteBodyWeight(id: string): Promise<void> {
  await db.bodyWeights.delete(id)
}
