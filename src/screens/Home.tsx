import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Download } from 'lucide-react'
import { db, isActive, WORKOUT_NAMES, type WorkoutId } from '../db'
import { saveBackup } from '../backup'
import { formatHeadDate, formatMinutes, formatShortDate, isoDay, startOfWeek } from '../format'
import { WEEK_GOAL } from '../queries'
import { loadStreak } from '../streak'
import { BodyWeightRow } from '../BodyWeightRow'
import { BreathRow } from '../BreathRow'
import { Hills } from '../Hills'
import type { Breath } from '../breathing'
import { Breathing } from './Breathing'
import { StretchRow } from '../StretchRow'
import { StreakFlame, streakNote } from '../StreakFlame'
import { DarkStatus } from '../StatusTone'
import { DrawnCheck } from '../motion'
import upperPhoto from '../images/oberkoerper.webp'
import lowerPhoto from '../images/unterkoerper.webp'

/** Studiofoto je Workout: Hantelbank für den Oberkörper, Beinpresse für den Unterkörper */
const PHOTOS: Record<WorkoutId, string> = { upper: upperPhoto, lower: lowerPhoto }

/** So hoch liegen die hellen Hügel unten auf dem Foto */
const HILLS_ON_PHOTO = 40

const countText = (n: number) => (n === 1 ? '1 Übung' : `${n} Übungen`)

interface Props {
  /** true = statt der Startseite ist die Auswahl der Atemübungen offen */
  breathing: boolean
  onBreathing: (open: boolean) => void
  onStart: (workout: WorkoutId) => void
  onOpenSession: (sessionId: string) => void
  onStretch: () => void
  onBreath: (breath: Breath) => void
}

export function Home({
  breathing,
  onBreathing,
  onStart,
  onOpenSession,
  onStretch,
  onBreath,
}: Props) {
  const sessions = useLiveQuery(() => db.sessions.orderBy('startedAt').reverse().toArray(), [])
  const counts = useLiveQuery(async () => {
    const all = (await db.exercises.toArray()).filter(isActive)
    const count = (w: WorkoutId) => all.filter((e) => e.workout === w).length
    return { upper: count('upper'), lower: count('lower') }
  }, [])
  // Mit einer neuen Woche wird neu gerechnet, auch wenn sich an den Daten nichts geändert hat.
  const week = startOfWeek(Date.now())
  const streak = useLiveQuery(() => loadStreak(), [week])

  const [backupNote, setBackupNote] = useState('')

  // Solange das Foto am oberen Rand steht, ist auch der Bereich mit Uhrzeit und Akku dunkel.
  const [hero, setHero] = useState<HTMLElement | null>(null)
  const [photoOnTop, setPhotoOnTop] = useState(true)
  useEffect(() => {
    // Ausgeblendet hat das Foto keinen Platz auf dem Bildschirm, dann gibt es nichts zu messen.
    if (!hero || breathing) return
    const check = () => setPhotoOnTop(hero.getBoundingClientRect().bottom > HILLS_ON_PHOTO)
    check()
    window.addEventListener('scroll', check, { passive: true })
    return () => window.removeEventListener('scroll', check)
  }, [hero, breathing])

  const backup = async () => {
    try {
      const result = await saveBackup()
      if (result === 'shared') setBackupNote('Sicherung erstellt.')
      if (result === 'downloaded') setBackupNote('Sicherung liegt im Download-Ordner.')
    } catch (error) {
      console.error(error)
      setBackupNote('Sicherung hat nicht geklappt. Versuch es noch einmal.')
    }
  }

  // Hinter der Auswahl bleibt die Startseite fertig geladen, sie ist nur ausgeblendet. So steht sie
  // beim Zurückkommen sofort wieder da, an der Stelle, an der man war (siehe src/App.tsx).
  const chooser = breathing && (
    <Breathing onBack={() => onBreathing(false)} onStart={onBreath} />
  )

  if (!sessions || !counts || !streak) return <>{chooser}</>

  const now = Date.now()
  const finished = sessions.filter((s) => s.endedAt !== null)
  const thisWeek = finished.filter((s) => s.startedAt >= week).length
  const next: WorkoutId = finished[0]?.workout === 'upper' ? 'lower' : 'upper'
  const other: WorkoutId = next === 'upper' ? 'lower' : 'upper'
  const note = streakNote(streak)

  return (
    <>
      {chooser}
      <main className="wn wn-home" hidden={breathing}>
        {photoOnTop && !breathing && <DarkStatus />}
        <header className="wn-hero" ref={setHero}>
          {/* Das Foto ist nur Stimmung. Alle Angaben stehen als Text darüber. */}
          <img key={next} src={PHOTOS[next]} alt="" fetchPriority="high" />
          <Hills place="photo" />
          <div className="wn-head">
            <time dateTime={isoDay(now)}>{formatHeadDate(now)}</time>
            <StreakFlame streak={streak} weekCount={thisWeek} />
          </div>
          <div>
            <h1>{WORKOUT_NAMES[next]}</h1>
            <p className="wn-sub">{countText(counts[next])}</p>
          </div>
        </header>

        <div className="wn-main">
          <button
            type="button"
            className="wn-primary wn-primary--arrow"
            onClick={() => onStart(next)}
            disabled={counts[next] === 0}
          >
            Training starten
            <svg
              width="25"
              height="22"
              viewBox="0 0 25 22"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden="true"
            >
              <path d="M1 11h22m-8-8 8 8-8 8" />
            </svg>
          </button>

          <button
            type="button"
            className="wn-other"
            onClick={() => onStart(other)}
            disabled={counts[other] === 0}
            aria-label={`${WORKOUT_NAMES[other]} starten, ${countText(counts[other])}`}
          >
            <Hills place="other" />
            <img src={PHOTOS[other]} alt="" />
            <span className="wn-copy">
              <span className="wn-label">{WORKOUT_NAMES[other]}</span>
              <span>{countText(counts[other])}</span>
            </span>
            <svg
              width="16"
              height="22"
              viewBox="0 0 16 22"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <path d="m4 5 6 6-6 6" />
            </svg>
          </button>

          <section className="wn-week" aria-labelledby="week-title">
            <Hills place="week" />
            <div className="wn-stat">
              <h2 className="wn-label" id="week-title">
                Diese Woche
              </h2>
              <span className="wn-value">
                {thisWeek >= WEEK_GOAL && (
                  <>
                    <DrawnCheck className="wn-ok" size={20} strokeWidth={2} label="Ziel erreicht" />{' '}
                  </>
                )}
                {thisWeek} von {WEEK_GOAL}
              </span>
            </div>
            {/* Über dem Ziel bleibt der Balken voll, die Zahl daneben zeigt die echte Anzahl. */}
            <div className="wn-track" aria-hidden="true">
              {Array.from({ length: WEEK_GOAL }, (_, i) => (
                <span key={i} className={i < thisWeek ? 'is-on' : undefined} />
              ))}
            </div>
            {note && <p className="wn-detail">{note}</p>}
          </section>

          <StretchRow onStart={onStretch} />

          <BreathRow onOpen={() => onBreathing(true)} />

          <BodyWeightRow />

          {finished.length > 0 && (
            <section className="wn-recent" aria-labelledby="recent-title">
              <Hills place="recent" />
              <h2 className="wn-label" id="recent-title">
                Letzte Trainings
              </h2>
              <ul>
                {finished.slice(0, 3).map((s) => (
                  <li key={s.id}>
                    <button type="button" className="wn-row" onClick={() => onOpenSession(s.id)}>
                      <span>
                        {formatShortDate(s.startedAt)} · {WORKOUT_NAMES[s.workout]}
                      </span>
                      <span>{formatMinutes((s.endedAt ?? s.startedAt) - s.startedAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <footer className="wn-foot">
            <button type="button" className="wn-quiet" onClick={backup}>
              <Download size={16} strokeWidth={1.5} aria-hidden="true" />
              Daten sichern
            </button>
            <p role="status">{backupNote}</p>
          </footer>
        </div>
      </main>
    </>
  )
}
