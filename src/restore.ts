import {
  db,
  isActive,
  type BodyWeight,
  type BreathRound,
  type Entry,
  type Exercise,
  type Session,
  type StretchRound,
  type Vacation,
} from './db'
import { startOfDay } from './format'
import { seedExercises } from './seed'

/*
 * Sicherung einlesen, das Gegenstück zu src/backup.ts. In zwei Schritten: `readBackup` prüft die Datei
 * und sagt, was darin steht, `applyBackup` übernimmt sie. Dazwischen fragt die App nach.
 *
 * Beim Übernehmen geht nichts verloren: Was es nur auf dem Gerät gibt, bleibt. Steht ein Datensatz an
 * beiden Stellen, gilt der zuletzt geänderte. Einzige Ausnahme sind die Startübungen auf einem Gerät, auf
 * dem noch nie trainiert wurde: Sie machen denen aus der Sicherung Platz.
 */

export interface Backup {
  exportedAt: number
  exercises: Exercise[]
  sessions: Session[]
  entries: Entry[]
  bodyWeights: BodyWeight[]
  vacations: Vacation[]
  stretchRounds: StretchRound[]
  breathRounds: BreathRound[]
}

/** Die Datei passt nicht. Der Text ist für den Bildschirm gedacht. */
export class BackupError extends Error {}

/** Neuere Dateien kennt diese Fassung der App nicht (siehe `version` in src/backup.ts). */
const NEWEST = 5

type Row = Record<string, unknown>

const isText = (v: unknown): v is string => typeof v === 'string' && v !== ''
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isMoment = (v: unknown) => v === null || isNumber(v)
const isMissing = (v: unknown) => v === undefined || v === null
const isWorkout = (v: unknown) => v === 'upper' || v === 'lower'

const CHECKS: Record<keyof Omit<Backup, 'exportedAt'>, (row: Row) => boolean> = {
  exercises: (r) =>
    isWorkout(r.workout) &&
    isText(r.name) &&
    isNumber(r.position) &&
    (r.weight === null || isNumber(r.weight)) &&
    isNumber(r.step) &&
    r.step > 0 &&
    Array.isArray(r.tips) &&
    r.tips.every((tip) => typeof tip === 'string') &&
    (isMissing(r.setting) || typeof r.setting === 'string') &&
    (isMissing(r.earlier) || (Array.isArray(r.earlier) && r.earlier.every(isNumber))) &&
    (isMissing(r.unit) || r.unit === 'kg' || r.unit === 'reps' || r.unit === 'sec') &&
    (isMissing(r.removedAt) || isNumber(r.removedAt)),
  sessions: (r) => isWorkout(r.workout) && isNumber(r.startedAt) && isMoment(r.endedAt),
  entries: (r) =>
    isText(r.sessionId) &&
    isText(r.exerciseId) &&
    isNumber(r.weight) &&
    typeof r.done === 'boolean' &&
    isMoment(r.doneAt) &&
    (isMissing(r.sets) || isNumber(r.sets)),
  bodyWeights: (r) => isNumber(r.measuredAt) && isNumber(r.weight),
  vacations: (r) => isNumber(r.startedAt) && isMoment(r.endedAt),
  stretchRounds: (r) => isNumber(r.doneAt) && isNumber(r.seconds),
  breathRounds: (r) => isNumber(r.doneAt) && isText(r.breath),
}

const BROKEN = 'Die Datei ist beschädigt. Nimm eine andere Sicherung.'

/** Prüft eine Sicherungsdatei. Wirft einen `BackupError`, wenn sie nicht zu gebrauchen ist. */
export async function readBackup(file: Blob): Promise<Backup> {
  let data: Row
  try {
    data = JSON.parse(await file.text()) as Row
  } catch {
    throw new BackupError('Das ist keine Sicherung dieser App.')
  }
  if (typeof data !== 'object' || data === null || data.app !== 'training' || !isNumber(data.version)) {
    throw new BackupError('Das ist keine Sicherung dieser App.')
  }
  if (data.version > NEWEST) {
    throw new BackupError('Die Sicherung ist neuer als diese App. Öffne die App neu und versuch es dann noch einmal.')
  }

  const table = <T>(name: keyof typeof CHECKS): T[] => {
    // Ältere Dateien kennen noch nicht alle Tabellen.
    const rows = data[name] ?? []
    if (!Array.isArray(rows)) throw new BackupError(BROKEN)
    for (const row of rows as Row[]) {
      if (typeof row !== 'object' || row === null || !isText(row.id) || !isNumber(row.updatedAt) || !CHECKS[name](row)) {
        throw new BackupError(BROKEN)
      }
    }
    return rows as T[]
  }

  const backup: Backup = {
    exportedAt: Date.parse(String(data.exportedAt)) || 0,
    exercises: table('exercises'),
    sessions: table('sessions'),
    entries: table('entries'),
    bodyWeights: table('bodyWeights'),
    vacations: table('vacations'),
    stretchRounds: table('stretchRounds'),
    breathRounds: table('breathRounds'),
  }
  if (backup.exercises.length === 0) throw new BackupError(BROKEN)
  // Vor Version 4 der Datenbank hießen zwei Übungen anders (src/db.ts). Solche Dateien gibt es kaum,
  // und falsch zugeordnete Gewichte wären schlimmer als eine klare Absage.
  const ids = new Set(backup.exercises.map((ex) => ex.id))
  if (data.version < 3 && ids.has('rueckenstrecker') && !ids.has('hyperextensions')) {
    throw new BackupError('Die Sicherung stammt aus einer zu alten Fassung der App.')
  }

  // Ein Training, das beim Sichern noch lief, gehört nicht in den Verlauf.
  const finished = backup.sessions.filter((s) => s.endedAt !== null)
  const known = new Set(finished.map((s) => s.id))
  return {
    ...backup,
    sessions: finished,
    entries: backup.entries.filter((e) => e.done && known.has(e.sessionId)),
  }
}

interface Stored {
  id: string
  updatedAt: number
}

/** Was aus der Sicherung übernommen wird: Neues und alles, was dort später geändert wurde */
function newer<T extends Stored>(here: T[], there: T[]): T[] {
  const own = new Map(here.map((row) => [row.id, row.updatedAt]))
  return there.filter((row) => row.updatedAt > (own.get(row.id) ?? -Infinity))
}

const seeds = new Map(seedExercises(0).map((ex) => [ex.id, ex]))

/**
 * Steht die Übung noch genau so da, wie die App sie angelegt hat? Das Gewicht zählt dabei nicht, es kommt am
 * Ende aus dem jüngsten Training.
 */
function isUntouched(ex: Exercise): boolean {
  const seed = seeds.get(ex.id)
  return (
    seed !== undefined &&
    !ex.removedAt &&
    ex.name === seed.name &&
    ex.workout === seed.workout &&
    ex.position === seed.position &&
    ex.step === seed.step &&
    ex.setting === seed.setting &&
    ex.tips.join('\n') === seed.tips.join('\n')
  )
}

/**
 * Übernimmt eine geprüfte Sicherung. Alles oder nichts: Geht unterwegs etwas schief, bleibt das Gerät,
 * wie es war. Gibt zurück, wie viele Trainings dazugekommen sind.
 */
export async function applyBackup(backup: Backup): Promise<number> {
  const tables = [
    db.exercises,
    db.sessions,
    db.entries,
    db.bodyWeights,
    db.vacations,
    db.stretchRounds,
    db.breathRounds,
  ]
  return db.transaction('rw', tables, async () => {
    const [exercises, sessions, entries, bodyWeights, vacations, stretchRounds, breathRounds] = await Promise.all([
      db.exercises.toArray(),
      db.sessions.toArray(),
      db.entries.toArray(),
      db.bodyWeights.toArray(),
      db.vacations.toArray(),
      db.stretchRounds.toArray(),
      db.breathRounds.toArray(),
    ])
    const before = new Set(sessions.map((s) => s.id))

    if (sessions.length === 0) {
      // Noch nie trainiert: Die Startübungen auf dem Gerät machen Platz. Selbst hinzugefügte bleiben.
      await db.exercises.bulkDelete(seedExercises(0).map((ex) => ex.id))
      await db.exercises.bulkPut(backup.exercises)
    } else {
      // Kommt die Datei von einem anderen Gerät, sind Startübungen, an denen hier niemand etwas geändert hat, nur
      // scheinbar jünger. Kennt das Gerät schon ein Training daraus, ist es dieselbe Geschichte: Der jüngere Stand gilt.
      const foreign = backup.sessions.every((s) => !before.has(s.id))
      const changed = foreign ? exercises.filter((ex) => !isUntouched(ex)) : exercises
      await db.exercises.bulkPut(newer(changed, backup.exercises))
    }
    await db.sessions.bulkPut(newer(sessions, backup.sessions))
    await db.entries.bulkPut(newer(entries, backup.entries))
    await db.stretchRounds.bulkPut(newer(stretchRounds, backup.stretchRounds))
    await db.breathRounds.bulkPut(newer(breathRounds, backup.breathRounds))

    // Pro Tag gibt es höchstens ein Körpergewicht. Das zuletzt geänderte bleibt.
    const byDay = new Map<number, BodyWeight>()
    for (const row of [...bodyWeights, ...backup.bodyWeights]) {
      const day = startOfDay(row.measuredAt)
      const other = byDay.get(day)
      if (!other || row.updatedAt > other.updatedAt) byDay.set(day, row)
    }
    await db.bodyWeights.clear()
    await db.bodyWeights.bulkPut([...byDay.values()])

    // Es läuft höchstens ein Urlaub. Wer hier inzwischen trainiert hat, ist nicht mehr im Urlaub.
    const openHere = vacations.some((v) => v.endedAt === null)
    const lastStart = Math.max(0, ...sessions.map((s) => s.startedAt))
    const free = newer(vacations, backup.vacations).filter(
      (v) => v.endedAt !== null || (!openHere && v.startedAt > lastStart),
    )
    await db.vacations.bulkPut(free)

    // Plätze lückenlos durchzählen: Beide Seiten können denselben Platz vergeben haben.
    const now = Date.now()
    const merged = await db.exercises.toArray()
    for (const workout of ['upper', 'lower'] as const) {
      const list = merged
        .filter((ex) => ex.workout === workout && isActive(ex))
        .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, 'de'))
      for (const [position, ex] of list.entries()) {
        if (ex.position !== position) await db.exercises.update(ex.id, { position, updatedAt: now })
      }
    }

    // Das letzte Gewicht kommt aus dem jüngsten Training, gleich von welcher Seite es stammt.
    const starts = new Map(
      (await db.sessions.toArray()).filter((s) => s.endedAt !== null).map((s) => [s.id, s.startedAt]),
    )
    const latest = new Map<string, { t: number; weight: number }>()
    for (const entry of await db.entries.toArray()) {
      const t = starts.get(entry.sessionId)
      if (!entry.done || t === undefined) continue
      if (t > (latest.get(entry.exerciseId)?.t ?? -Infinity)) latest.set(entry.exerciseId, { t, weight: entry.weight })
    }
    for (const ex of merged) {
      const weight = latest.get(ex.id)?.weight
      if (weight !== undefined && weight !== ex.weight) await db.exercises.update(ex.id, { weight, updatedAt: now })
    }

    return backup.sessions.filter((s) => !before.has(s.id)).length
  })
}
