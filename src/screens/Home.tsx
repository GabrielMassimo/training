import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, isActive, WORKOUT_NAMES, type WorkoutId } from '../db'
import { BackupRow } from '../BackupRow'
import { formatHeadDate, formatMinutes, formatShortDate, isoDay, startOfWeek } from '../format'
import { useDaytime, useToday } from '../daytime'
import { loadPoints } from '../points'
import { WEEK_GOAL } from '../queries'
import { loadStreak } from '../streak'
import { photoOf } from '../studio-photos'
import { BodyWeightRow } from '../BodyWeightRow'
import { BreathRow } from '../BreathRow'
import { ExerciseFigure } from '../ExerciseFigure'
import { Hills } from '../Hills'
import type { Breath } from '../breathing'
import type { StretchPlan } from '../stretching'
import { Breathing } from './Breathing'
import { StretchPlans } from './StretchPlans'
import { StretchRow } from '../StretchRow'
import { StreakFlame, streakNote } from '../StreakFlame'
import { StatusTone } from '../StatusTone'
import { DrawnCheck } from '../motion'
import { TreeInfo } from '../TreeInfo'
import { TreeView } from '../TreeView'

/** So hoch über dem unteren Rand der Terrasse beginnt der helle Stein und nachts, wo er dunkel ist, die Seite */
const STONE_HIGH = 139
const FOOT_HIGH = 40

/** Die Zeichnung zu jeder Einheit: eine Übung, die dafür steht */
const SIGN: Record<WorkoutId, string> = { upper: 'schraegbankdruecken', lower: 'beinpresse' }

const countText = (n: number) => (n === 1 ? '1 Übung' : `${n} Übungen`)

/** Unterseite der Startseite: die Auswahl der Dehnrunden oder der Atemübungen. null = keine offen */
export type HomePage = null | 'stretching' | 'breathing'

interface Props {
  page: HomePage
  onPage: (page: HomePage) => void
  onStart: (workout: WorkoutId) => void
  onOpenSession: (sessionId: string) => void
  onStretch: (plan: StretchPlan) => void
  onBreath: (breath: Breath) => void
}

export function Home({
  page,
  onPage,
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
  // Bleibt die App offen, zeichnet die Seite an jedem neuen Tag neu: Datum, Dehnen, Atmen und Woche stimmen dann.
  // Mit einer neuen Woche wird auch die Serie neu gerechnet.
  const week = startOfWeek(useToday())
  const streak = useLiveQuery(() => loadStreak(), [week])
  const points = useLiveQuery(() => loadPoints(), [])
  // Morgens, tagsüber und abends liegt die Terrasse in einem anderen Licht, das Studio auf den Fotos auch.
  const daytime = useDaytime()

  // Solange die Terrasse am oberen Rand steht, hat auch der Bereich mit Uhrzeit und Akku den Ton ihres Himmels.
  const [hero, setHero] = useState<HTMLElement | null>(null)
  const [skyOnTop, setSkyOnTop] = useState(true)
  useEffect(() => {
    // Ausgeblendet hat sie keinen Platz auf dem Bildschirm, dann gibt es nichts zu messen.
    if (!hero || page) return
    const edge = daytime === 'night' ? FOOT_HIGH : STONE_HIGH
    const check = () => setSkyOnTop(hero.getBoundingClientRect().bottom > edge)
    check()
    window.addEventListener('scroll', check, { passive: true })
    return () => window.removeEventListener('scroll', check)
  }, [hero, page, daytime])

  // Hinter der Auswahl bleibt die Startseite fertig geladen, sie ist nur ausgeblendet. So steht sie
  // beim Zurückkommen sofort wieder da, an der Stelle, an der man war (siehe src/App.tsx).
  const back = () => onPage(null)
  const chooser =
    page === 'breathing' ? (
      <Breathing onBack={back} onStart={onBreath} />
    ) : page === 'stretching' ? (
      <StretchPlans onBack={back} onStart={onStretch} />
    ) : null

  if (!sessions || !counts || !streak || !points) return <>{chooser}</>

  const now = Date.now()
  const finished = sessions.filter((s) => s.endedAt !== null)
  const thisWeek = finished.filter((s) => s.startedAt >= week).length
  const next: WorkoutId = finished[0]?.workout === 'upper' ? 'lower' : 'upper'
  const other: WorkoutId = next === 'upper' ? 'lower' : 'upper'
  const note = streakNote(streak)

  return (
    <>
      {chooser}
      <main className="wn wn-home" hidden={page !== null}>
        <h1 className="wn-unseen">Start</h1>
        {skyOnTop && !page && <StatusTone color={`var(--wn-sky-${daytime})`} />}
        <header className={`wn-hero is-${daytime}`} ref={setHero}>
          <TreeView daytime={daytime} />
          <div className="wn-head">
            <time dateTime={isoDay(now)}>{formatHeadDate(now)}</time>
            <StreakFlame streak={streak} weekCount={thisWeek} />
          </div>
          <TreeInfo points={points} />
        </header>

        <div className="wn-main">
          <button
            type="button"
            className="wn-next"
            onClick={() => onStart(next)}
            disabled={counts[next] === 0}
            aria-label={`${WORKOUT_NAMES[next]}, ${countText(counts[next])}: Training starten`}
          >
            {/* Das Foto ist nur Stimmung. Alle Angaben stehen als Text darüber. */}
            <img src={photoOf(next, daytime)} alt="" />
            <span className="wn-next__name">
              <span className="wn-next__sign">
                <ExerciseFigure id={SIGN[next]} size={62} wide={76} />
              </span>
              <span className="wn-next__copy">
                <b>{WORKOUT_NAMES[next]}</b>
                <span>{countText(counts[next])}</span>
              </span>
            </span>
            <span className="wn-next__go">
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
            </span>
          </button>

          <button
            type="button"
            className="wn-other"
            onClick={() => onStart(other)}
            disabled={counts[other] === 0}
            aria-label={`${WORKOUT_NAMES[other]} starten, ${countText(counts[other])}`}
          >
            <Hills place="other" />
            <span className="wn-sign">
              <ExerciseFigure id={SIGN[other]} size={62} wide={76} />
            </span>
            <span className="wn-copy">
              {/* Wird es eng, trennt sich das Wort an der richtigen Stelle. */}
              <span className="wn-label">{WORKOUT_NAMES[other].replace('körper', '\u00adkörper')}</span>
              <span>{countText(counts[other])}</span>
            </span>
            <img src={photoOf(other, daytime)} alt="" />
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

          <StretchRow onOpen={() => onPage('stretching')} />

          <BreathRow onOpen={() => onPage('breathing')} />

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

          <BackupRow trained={finished.length > 0} />
        </div>
      </main>
    </>
  )
}
