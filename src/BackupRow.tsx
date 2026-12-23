import { useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { lastBackup, saveBackup } from './backup'
import { Dialog } from './Dialog'
import { daysSince, formatDay, formatLastTime } from './format'
import { applyBackup, BackupError, readBackup, type Backup } from './restore'

/** Nach so vielen Tagen ohne Sicherung erinnert die Zeile daran. */
const REMIND_AFTER_DAYS = 30

const trainings = (n: number) => (n === 1 ? '1 Training' : `${n} Trainings`)

/**
 * „Daten sichern" am Fuß der Startseite. Öffnet ein Fenster mit beiden Richtungen: eine Datei
 * erstellen (src/backup.ts) oder eine wieder einlesen (src/restore.ts), zum Beispiel auf einem neuen iPhone.
 */
export function BackupRow({ trained }: { trained: boolean }) {
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [found, setFound] = useState<Backup | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const now = Date.now()
  const last = lastBackup()
  const old = trained && last !== null && daysSince(last, now) >= REMIND_AFTER_DAYS

  const show = () => {
    setFound(null)
    setError('')
    setNote('')
    setOpen(true)
  }

  const save = async () => {
    setError('')
    try {
      const result = await saveBackup()
      if (result === 'cancelled') return
      setNote(result === 'shared' ? 'Sicherung erstellt' : 'Sicherung liegt im Download-Ordner')
      setOpen(false)
    } catch (problem) {
      console.error(problem)
      setError('Das Sichern hat nicht geklappt. Versuch es noch einmal.')
    }
  }

  const read = async (file: File | undefined) => {
    if (!file) return
    setError('')
    try {
      setFound(await readBackup(file))
    } catch (problem) {
      setError(problem instanceof BackupError ? problem.message : 'Die Datei lässt sich nicht lesen.')
    }
  }

  const apply = async () => {
    if (!found || busy) return
    setBusy(true)
    try {
      const added = await applyBackup(found)
      setNote(added > 0 ? `Eingelesen, ${trainings(added)} neu dabei` : 'Eingelesen, keine neuen Trainings')
      setOpen(false)
    } catch (problem) {
      console.error(problem)
      setError('Das Einlesen hat nicht geklappt. An deinen Daten hat sich nichts geändert.')
    }
    setBusy(false)
  }

  return (
    <footer className="wn-foot">
      <button type="button" className="wn-quiet" onClick={show} aria-haspopup="dialog">
        <Download size={16} strokeWidth={1.5} aria-hidden="true" />
        Daten sichern
      </button>
      <p role="status">{note || (old ? `Zuletzt gesichert ${formatLastTime(last, now)}` : '')}</p>

      {open && (
        <Dialog
          sheet
          title={found ? 'Sicherung einlesen?' : 'Daten sichern'}
          onClose={() => setOpen(false)}
        >
          {found ? (
            <>
              <p>
                {found.exportedAt > 0 && `Vom ${formatDay(found.exportedAt)}, mit `}
                {trainings(found.sessions.length)}.
              </p>
              <p>Was schon auf diesem Gerät steht, bleibt erhalten.</p>
            </>
          ) : (
            <p>
              Deine Trainings liegen nur auf diesem Gerät. Mit einer Sicherung in „Dateien“ gehen sie nicht
              verloren.{last !== null && ` Zuletzt gesichert ${formatLastTime(last, now)}.`}
            </p>
          )}
          {error && (
            <p className="wn-error" role="alert">
              {error}
            </p>
          )}
          <div className="wn-dialog__actions">
            {found ? (
              <>
                <button type="button" className="wn-primary" onClick={apply} disabled={busy}>
                  Einlesen
                </button>
                <button type="button" className="wn-secondary" onClick={() => setOpen(false)}>
                  Abbrechen
                </button>
              </>
            ) : (
              <>
                <button type="button" className="wn-primary" onClick={save}>
                  Sicherung erstellen
                </button>
                <button type="button" className="wn-secondary" onClick={() => input.current?.click()}>
                  Sicherung einlesen
                </button>
                <button type="button" className="wn-quiet" onClick={() => setOpen(false)}>
                  Schließen
                </button>
              </>
            )}
          </div>
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              void read(e.target.files?.[0])
              // Dieselbe Datei soll sich noch einmal wählen lassen.
              e.target.value = ''
            }}
          />
        </Dialog>
      )}
    </footer>
  )
}
