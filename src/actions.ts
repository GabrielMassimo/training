import {
  db,
  isActive,
  type Entry,
  type Exercise,
  type Session,
  type Unit,
  type WorkoutId,
} from './db'
import type { CatalogItem } from './catalog'
import { fixedStep, newId, roundKg, startOfDay } from './format'
import { POINTS_BREATH, POINTS_STRETCH } from './points'
import { MIN_ROUND_SECONDS } from './stretching'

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
  sets?: number
}

/** Mehr Sätze zählt die App nicht mit, das wäre ein Versehen. */
export const MAX_SETS = 10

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
    // Wer nicht mitzählt, bekommt auch kein leeres Feld.
    const sets = next.sets === undefined ? {} : { sets: next.sets || undefined }
    if (existing) {
      await db.entries.update(existing.id, { weight, done, doneAt, ...sets, updatedAt: now })
    } else {
      await db.entries.add({
        id: newId(),
        sessionId: session.id,
        exerciseId: exercise.id,
        weight,
        done,
        doneAt,
        ...sets,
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

/** Zählt einen Satz dazu oder nimmt einen zurück. Gibt false zurück, wenn die Übung noch kein Gewicht hat. */
export const countSet = (session: Session, exercise: Exercise, delta: 1 | -1) =>
  saveEntry(session, exercise, (current) => ({
    sets: Math.min(MAX_SETS, Math.max(0, (current?.sets ?? 0) + delta)),
  }))

/** Wechselt zur nächsten Schrittweite und merkt sie sich für diese Übung. */
export async function cycleStep(exercise: Exercise): Promise<void> {
  const next = STEPS[(STEPS.indexOf(exercise.step) + 1) % STEPS.length]
  await db.exercises.update(exercise.id, { step: next, updatedAt: Date.now() })
}

/** Zählt die Übung als trainiert? Abgehakt oder mit mindestens einem gezählten Satz. */
export const isTrained = (entry: Entry) => entry.done || (entry.sets ?? 0) > 0

/**
 * Beendet das Workout: Die Gewichte der trainierten Übungen werden zum neuen "letzten Gewicht". Wer Sätze
 * gezählt und nur das Abhaken vergessen hat, verliert nichts.
 */
export async function finishWorkout(session: Session): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.sessions, db.entries, db.exercises, db.vacations, async () => {
    const entries = await db.entries.where('sessionId').equals(session.id).toArray()
    for (const entry of entries) {
      if (isTrained(entry)) {
        if (!entry.done) await db.entries.update(entry.id, { done: true, doneAt: now, updatedAt: now })
        await db.exercises.update(entry.exerciseId, { weight: entry.weight, updatedAt: now })
      } else {
        await db.entries.delete(entry.id)
      }
    }
    await db.sessions.update(session.id, { endedAt: now, updatedAt: now })
    // Wer wieder trainiert, ist nicht mehr im Urlaub.
    await closeVacation(now)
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

/* Urlaub: In dieser Zeit reißt die Serie nicht (src/streak.ts). */

/**
 * Beendet den laufenden Urlaub. Nur innerhalb einer Transaktion aufrufen, die db.vacations einschließt.
 * Ein Urlaub, der erst heute begonnen hat, war ein Versehen oder hat sich erledigt:
 * Er wird gelöscht, damit die Woche nicht als Urlaubswoche gilt.
 */
async function closeVacation(now: number): Promise<void> {
  const open = await db.vacations.filter((v) => v.endedAt === null).toArray()
  for (const vacation of open) {
    if (startOfDay(vacation.startedAt) === startOfDay(now)) {
      await db.vacations.delete(vacation.id)
    } else {
      await db.vacations.update(vacation.id, { endedAt: now, updatedAt: now })
    }
  }
}

/** Stellt auf Urlaub. Läuft schon einer, passiert nichts. */
export async function startVacation(): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.vacations, async () => {
    const open = await db.vacations.filter((v) => v.endedAt === null).first()
    if (open) return
    await db.vacations.add({ id: newId(), startedAt: now, endedAt: null, updatedAt: now })
  })
}

/** Beendet den Urlaub von Hand. Mit dem nächsten Training endet er auch von selbst. */
export async function endVacation(): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.vacations, () => closeVacation(now))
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

/**
 * Hält eine zu Ende gebrachte Dehnrunde fest. seconds ist die wirklich gedehnte Zeit.
 * Eine Runde, in der fast alles übersprungen wurde, wird nicht gespeichert. Gibt zurück, wie viele Punkte der
 * Baum dafür bekommt: Es gibt sie nur für die erste Runde des Tages.
 */
export async function saveStretchRound(seconds: number, plan: string): Promise<number> {
  const whole = Math.floor(seconds)
  if (whole < MIN_ROUND_SECONDS) return 0
  const now = Date.now()
  return db.transaction('rw', db.stretchRounds, async () => {
    const again = await db.stretchRounds.where('doneAt').aboveOrEqual(startOfDay(now)).count()
    await db.stretchRounds.add({ id: newId(), doneAt: now, seconds: whole, plan, updatedAt: now })
    return again > 0 ? 0 : POINTS_STRETCH
  })
}

/**
 * Hält eine zu Ende gebrachte Atemübung fest, eine abgebrochene nie. Gibt wie beim Dehnen die Punkte für den
 * Baum zurück.
 */
export async function saveBreathRound(breath: string): Promise<number> {
  const now = Date.now()
  return db.transaction('rw', db.breathRounds, async () => {
    const again = await db.breathRounds.where('doneAt').aboveOrEqual(startOfDay(now)).count()
    await db.breathRounds.add({ id: newId(), doneAt: now, breath, updatedAt: now })
    return again > 0 ? 0 : POINTS_BREATH
  })
}

export async function deleteBodyWeight(id: string): Promise<void> {
  await db.bodyWeights.delete(id)
}

/* Übungen verwalten */

/** Angaben zu einer Übung, wie sie das Formular liefert */
export interface ExerciseDraft {
  name: string
  workout: WorkoutId
  tips: string[]
  setting: string
}

/** Höchstens drei Tipps, jeder einzeilig, ohne leere */
const cleanTips = (tips: string[]) =>
  tips
    .map((tip) => tip.replace(/\s+/g, ' ').trim())
    .filter((tip) => tip !== '')
    .slice(0, 3)

/** Der Platz hinter der letzten Übung des Workouts. Nur innerhalb einer Transaktion aufrufen. */
async function endOf(workout: WorkoutId): Promise<number> {
  const all = await db.exercises.where('workout').equals(workout).toArray()
  return all.reduce((max, e) => Math.max(max, e.position), -1) + 1
}

/**
 * Nimmt eine Übung aus dem Grundrepertoire ans Ende des Workouts auf.
 * War sie früher schon dabei, kommt sie mit ihren Werten und Tipps zurück.
 */
export async function addFromCatalog(item: CatalogItem, workout: WorkoutId): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.exercises, async () => {
    const existing = await db.exercises.get(item.id)
    const position = await endOf(workout)
    if (existing) {
      if (isActive(existing)) return
      await db.exercises.update(item.id, { workout, position, removedAt: null, updatedAt: now })
      return
    }
    await db.exercises.add({
      id: item.id,
      workout,
      name: item.name,
      position,
      weight: null,
      step: item.step,
      tips: item.tips,
      unit: item.unit,
      updatedAt: now,
    })
  })
}

/** Nimmt eine früher entfernte Übung wieder auf, ans Ende des gewählten Workouts. */
export async function restoreExercise(id: string, workout: WorkoutId): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.exercises, async () => {
    const existing = await db.exercises.get(id)
    if (!existing || isActive(existing)) return
    const position = await endOf(workout)
    await db.exercises.update(id, { workout, position, removedAt: null, updatedAt: now })
  })
}

/** Legt eine eigene Übung an. Ihr erster Wert wird im Workout eingetragen. */
export async function createExercise(draft: ExerciseDraft, unit: Unit): Promise<void> {
  const now = Date.now()
  const setting = draft.setting.trim()
  await db.transaction('rw', db.exercises, async () => {
    const position = await endOf(draft.workout)
    await db.exercises.add({
      id: newId(),
      workout: draft.workout,
      name: draft.name.trim(),
      position,
      weight: null,
      step: fixedStep(unit) ?? 2.5,
      tips: cleanTips(draft.tips),
      ...(setting ? { setting } : {}),
      unit,
      updatedAt: now,
    })
  })
}

/** Ändert Name, Workout, Tipps und Geräte-Einstellung. Bei einem Wechsel des Workouts kommt die Übung dort ans Ende. */
export async function updateExercise(id: string, draft: ExerciseDraft): Promise<void> {
  const now = Date.now()
  const setting = draft.setting.trim()
  await db.transaction('rw', db.exercises, async () => {
    const existing = await db.exercises.get(id)
    if (!existing) return
    const moved =
      existing.workout !== draft.workout
        ? { workout: draft.workout, position: await endOf(draft.workout) }
        : {}
    await db.exercises.update(id, {
      name: draft.name.trim(),
      tips: cleanTips(draft.tips),
      // undefined entfernt das Feld
      setting: setting || undefined,
      ...moved,
      updatedAt: now,
    })
  })
}

/**
 * Stellt eine Übung an einen bestimmten Platz (ab 0), im selben oder im anderen Workout.
 * Ein Platz außerhalb der Liste heißt: ganz an den Anfang oder ans Ende.
 */
export async function placeExercise(id: string, workout: WorkoutId, index: number): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.exercises, async () => {
    const exercise = await db.exercises.get(id)
    if (!exercise || !isActive(exercise)) return
    const others = async (w: WorkoutId) =>
      (await db.exercises.where('workout').equals(w).sortBy('position')).filter(
        (e) => isActive(e) && e.id !== id,
      )
    // Plätze neu durchzählen, damit sie lückenlos bleiben
    const count = async (list: Exercise[]) => {
      for (const [position, e] of list.entries()) {
        if (e.position === position && e.workout === workout) continue
        if (e.id === id) await db.exercises.update(id, { workout, position, updatedAt: now })
        else if (e.position !== position) await db.exercises.update(e.id, { position, updatedAt: now })
      }
    }
    const list = await others(workout)
    list.splice(Math.min(list.length, Math.max(0, index)), 0, exercise)
    await count(list)
    if (exercise.workout !== workout) await count(await others(exercise.workout))
  })
}

/**
 * Nimmt eine Übung aus dem Workout. Hat sie schon Werte, bleibt sie für Verlauf und
 * Statistik erhalten und lässt sich später wieder aufnehmen. Ohne Werte wird sie gelöscht.
 */
export async function removeExercise(id: string): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.exercises, db.entries, async () => {
    const exercise = await db.exercises.get(id)
    if (!exercise) return
    const trained = (await db.entries.where('exerciseId').equals(id).count()) > 0
    const hasValues = trained || exercise.weight !== null || (exercise.earlier?.length ?? 0) > 0
    if (hasValues) {
      await db.exercises.update(id, { removedAt: now, updatedAt: now })
    } else {
      await db.exercises.delete(id)
    }
  })
}
