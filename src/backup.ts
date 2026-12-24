import { db } from './db'

export type BackupResult = 'shared' | 'downloaded' | 'cancelled'

const LAST = 'sicherung-zuletzt'

/** Wann zuletzt eine Sicherung erstellt wurde. null = noch nie oder nicht gemerkt. */
export function lastBackup(): number | null {
  try {
    return Number(localStorage.getItem(LAST)) || null
  } catch {
    return null
  }
}

function noteBackup(): void {
  try {
    localStorage.setItem(LAST, String(Date.now()))
  } catch {
    // Dann fehlt nur die Angabe, wann zuletzt gesichert wurde.
  }
}

/** Alle Daten der App als ein Paket, so wie sie in der Datenbank liegen. */
async function buildBackup() {
  const [exercises, sessions, entries, bodyWeights, vacations, stretchRounds, breathRounds] = await Promise.all([
    db.exercises.toArray(),
    db.sessions.toArray(),
    db.entries.toArray(),
    db.bodyWeights.toArray(),
    db.vacations.toArray(),
    db.stretchRounds.toArray(),
    db.breathRounds.toArray(),
  ])
  return {
    app: 'training',
    // 2 = mit Körpergewicht, 3 = mit Urlauben, 4 = mit Dehnrunden, 5 = mit Atemübungen
    version: 5,
    exportedAt: new Date().toISOString(),
    exercises,
    sessions,
    entries,
    bodyWeights,
    vacations,
    stretchRounds,
    breathRounds,
  }
}

/**
 * Erstellt eine Sicherungsdatei. Auf dem Handy öffnet sich das Teilen-Menü
 * (z. B. "In Dateien sichern"), am Laptop landet die Datei im Download-Ordner.
 */
export async function saveBackup(): Promise<BackupResult> {
  const data = await buildBackup()
  const day = new Date().toLocaleDateString('sv-SE') // ergibt 2026-12-19
  const name = `training-sicherung-${day}.json`
  const file = new File([JSON.stringify(data, null, 2)], name, { type: 'application/json' })

  const onPhone = window.matchMedia('(pointer: coarse)').matches
  if (onPhone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Training – Sicherung' })
      noteBackup()
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
      // Teilen nicht möglich: weiter unten als normaler Download versuchen.
    }
  }

  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  noteBackup()
  return 'downloaded'
}
