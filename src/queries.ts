import { db, type Session } from './db'

export interface SessionRow {
  id: string
  name: string
  weight: number
}

export interface SessionDetails {
  session: Session
  rows: SessionRow[]
}

/** Ein Training mit seinen erledigten Übungen, in der Reihenfolge des Workouts. null = nicht gefunden. */
export async function loadSession(sessionId: string): Promise<SessionDetails | null> {
  const session = await db.sessions.get(sessionId)
  if (!session) return null
  const entries = (await db.entries.where('sessionId').equals(sessionId).toArray()).filter(
    (e) => e.done,
  )
  const exercises = await db.exercises.bulkGet(entries.map((e) => e.exerciseId))
  const rows = entries
    .map((entry, i) => ({
      id: entry.id,
      name: exercises[i]?.name ?? 'Entfernte Übung',
      position: exercises[i]?.position ?? Number.MAX_SAFE_INTEGER,
      weight: entry.weight,
    }))
    .sort((a, b) => a.position - b.position)
  return { session, rows }
}

export interface HistoryItem {
  session: Session
  /** Anzahl erledigter Übungen */
  count: number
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
