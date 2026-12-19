import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Minus, Plus } from 'lucide-react'
import { db, WORKOUT_NAMES, type Entry, type Exercise, type Session } from '../db'
import { adjustWeight, cycleStep, setDone, setWeight } from '../actions'
import { loadExercises } from '../queries'
import { ExerciseFigure } from '../ExerciseFigure'
import { formatAmount, formatClock, formatKg, parseAmount, unitLabel } from '../format'
import { WeightInput } from '../WeightInput'
import { DrawnCheck, Glide, useRoll } from '../motion'

interface Props {
  session: Session
  /** true = eben über „Workout starten" geöffnet: die Übungen erscheinen nacheinander */
  fresh: boolean
  onFinish: (session: Session) => void
  onDiscard: (session: Session) => void
}

export function Workout({ session, fresh, onFinish, onDiscard }: Props) {
  const exercises = useLiveQuery(() => loadExercises(session.workout), [session.workout])
  const entries = useLiveQuery(
    () => db.entries.where('sessionId').equals(session.id).toArray(),
    [session.id],
  )
  // undefined = die App klappt automatisch die nächste offene Übung auf
  const [picked, setPicked] = useState<string | null | undefined>(undefined)
  const [ending, setEnding] = useState(false)
  const endPanel = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const curtain = useRef<HTMLDivElement>(null)
  const foot = useRef<HTMLElement>(null)

  // Die Abfrage klappt unterhalb des Knopfs auf: ins Bild holen, damit nichts verdeckt ist.
  useEffect(() => {
    if (ending) endPanel.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [ending])

  if (!exercises || !entries) return null

  const entryOf = new Map(entries.map((e) => [e.exerciseId, e]))
  const doneCount = entries.filter((e) => e.done).length
  const nextOpen = exercises.find((ex) => !entryOf.get(ex.id)?.done)
  const openId = picked === undefined ? (nextOpen?.id ?? null) : picked

  return (
    <main className="screen screen--workout">
      <header className="workout-head">
        <div>
          <p className="accent-label">{WORKOUT_NAMES[session.workout]}</p>
          <p className="sub num">
            {doneCount} von {exercises.length} erledigt
          </p>
        </div>
        <Clock startedAt={session.startedAt} />
        <span
          className="workout-head__progress"
          style={{ transform: `scaleX(${exercises.length > 0 ? doneCount / exercises.length : 0})` }}
          aria-hidden="true"
        />
      </header>

      {/*
        Zeile und Karte jeder Übung sind beide da, eine von beiden ist zugeklappt.
        So kann die Karte weich aufgehen, statt umzuspringen. Die zugeklappte Hälfte
        ist mit inert für Finger, Tastatur und Vorlese-Funktionen nicht vorhanden.
        Glide lässt alles, was dabei seinen Platz wechselt, herübergleiten.
      */}
      <Glide
        trigger={openId}
        targets={() => [
          ...(Array.from(list.current?.children ?? []) as HTMLElement[]),
          curtain.current,
          foot.current,
        ]}
      >
        <ul ref={list} className={fresh ? 'exercise-list is-fresh' : 'exercise-list'}>
          {exercises.map((ex, i) => {
            const open = openId === ex.id
            return (
              <li
                key={ex.id}
                className={open ? 'item is-open' : 'item'}
                style={{ '--i': Math.min(i, 8) } as CSSProperties}
              >
                <div className={open ? 'fold fold--row' : 'fold fold--row is-open'} inert={open}>
                  <ExerciseRow
                    exercise={ex}
                    entry={entryOf.get(ex.id)}
                    onOpen={() => setPicked(ex.id)}
                  />
                </div>
                <div className={open ? 'fold fold--card is-open' : 'fold fold--card'} inert={!open}>
                  <ExerciseCard
                    session={session}
                    exercise={ex}
                    entry={entryOf.get(ex.id)}
                    active={open}
                    onCollapse={() => setPicked(null)}
                    onDone={() => setPicked(undefined)}
                  />
                </div>
              </li>
            )
          })}
        </ul>

        {/* Deckt beim Gleiten ab, was unter der Liste hervorschauen würde */}
        <div className="curtain" ref={curtain} aria-hidden="true" />

        <footer className="workout-foot" ref={foot}>
          {ending ? (
            <div className="panel" ref={endPanel} role="group" aria-label="Workout beenden">
              <p className="panel__title">
                {doneCount > 0 ? 'Workout beenden?' : 'Noch nichts erledigt'}
              </p>
              <p className="sub">
                {doneCount > 0
                  ? `${doneCount} von ${exercises.length} Übungen werden gespeichert.`
                  : 'Ohne erledigte Übung wird nichts gespeichert.'}
              </p>
              {doneCount > 0 && (
                <button className="btn btn--primary" onClick={() => onFinish(session)}>
                  Beenden und speichern
                </button>
              )}
              <button className="btn btn--outline" onClick={() => setEnding(false)}>
                Weiter trainieren
              </button>
              <button className="btn btn--text" onClick={() => onDiscard(session)}>
                Workout verwerfen
              </button>
            </div>
          ) : (
            <button className="btn btn--outline" onClick={() => setEnding(true)}>
              Workout beenden
            </button>
          )}
        </footer>
      </Glide>
    </main>
  )
}

/** Stoppuhr. Rechnet immer aus der Startzeit, läuft also auch nach einem Neustart der App richtig weiter. */
function Clock({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const id = window.setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return (
    <p className="clock num" role="timer" aria-label="Trainingsdauer">
      {formatClock(now - startedAt)}
    </p>
  )
}

function ExerciseRow({
  exercise,
  entry,
  onOpen,
}: {
  exercise: Exercise
  entry: Entry | undefined
  onOpen: () => void
}) {
  const weight = entry?.weight ?? exercise.weight
  const done = entry?.done ?? false
  return (
    <button className={done ? 'row is-done' : 'row'} onClick={onOpen} aria-expanded="false">
      <span className="row__name">
        {done && <DrawnCheck className="row__check" size={18} strokeWidth={1.75} label="Erledigt" />}
        {exercise.name}
      </span>
      <span className="row__weight num">
        {weight !== null ? formatAmount(weight, exercise.unit) : '–'}
      </span>
    </button>
  )
}

function ExerciseCard({
  session,
  exercise,
  entry,
  active,
  onCollapse,
  onDone,
}: {
  session: Session
  exercise: Exercise
  entry: Entry | undefined
  /** true = die Karte ist aufgeklappt. Nur dann bewegt sich die Figur. */
  active: boolean
  onCollapse: () => void
  onDone: () => void
}) {
  const [editing, setEditing] = useState(false)
  const weight = entry?.weight ?? exercise.weight
  const done = entry?.done ?? false
  const valueRef = useRoll<HTMLSpanElement>(weight)

  // Eine zugeklappte Karte merkt sich keine offene Eingabe.
  useEffect(() => {
    if (!active) setEditing(false)
  }, [active])

  // Übungen mit dem eigenen Körpergewicht: statt kg zählen die Wiederholungen.
  const reps = exercise.unit === 'reps'
  const step = reps ? 1 : exercise.step

  const change = (delta: number) => adjustWeight(session, exercise, delta)

  const commit = (text: string) => {
    const value = parseAmount(text, exercise.unit)
    if (value !== null) void setWeight(session, exercise, value)
    setEditing(false)
  }

  const toggleDone = async () => {
    const saved = await setDone(session, exercise, !done)
    if (!saved) {
      // Ohne Gewicht lässt sich nichts abhaken: erst die Eingabe öffnen.
      setEditing(true)
      return
    }
    if (!done) onDone()
  }

  return (
    <article className="exercise">
      <div className="exercise__head">
        <h2>
          <button className="exercise__name" onClick={onCollapse} aria-expanded="true">
            {exercise.name}
          </button>
        </h2>
        <ExerciseFigure id={exercise.id} size={64} animated={active} />
      </div>

      <div className="exercise__meta">
        <p className="sub num">
          {exercise.weight !== null
            ? `Zuletzt ${formatAmount(exercise.weight, exercise.unit)}`
            : reps
              ? 'Noch keine Wiederholungen eingetragen'
              : 'Noch kein Gewicht eingetragen'}
        </p>
        {!reps && (
          <button
            className="chip num"
            onClick={() => cycleStep(exercise)}
            aria-label={`Schrittweite ${formatKg(exercise.step)} Kilo. Tippen zum Ändern.`}
          >
            Schritt {formatKg(exercise.step)} kg
          </button>
        )}
      </div>

      <div className="stepper">
        <button
          className="round"
          onClick={() => change(-step)}
          aria-label={reps ? 'Eine Wiederholung weniger' : 'Gewicht verringern'}
        >
          <Minus size={22} strokeWidth={1.5} aria-hidden="true" />
        </button>
        {editing ? (
          <WeightInput
            initial={weight !== null ? formatKg(weight) : ''}
            onCommit={commit}
            onCancel={() => setEditing(false)}
            label={reps ? 'Wiederholungen' : undefined}
            whole={reps}
          />
        ) : (
          <button
            className="weight"
            onClick={() => setEditing(true)}
            aria-label={
              weight === null
                ? reps
                  ? 'Wiederholungen eingeben'
                  : 'Gewicht eingeben'
                : reps
                  ? `${formatKg(weight)} Wiederholungen. Tippen, um die Zahl direkt einzugeben.`
                  : `${formatKg(weight)} Kilo. Tippen, um das Gewicht direkt einzugeben.`
            }
          >
            <span ref={valueRef} className="weight__value num">
              {weight !== null ? formatKg(weight) : '–'}
            </span>
            <span className="weight__unit">{unitLabel(exercise.unit)}</span>
          </button>
        )}
        <button
          className="round"
          onClick={() => change(step)}
          aria-label={reps ? 'Eine Wiederholung mehr' : 'Gewicht erhöhen'}
        >
          <Plus size={22} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      {(exercise.tips.length > 0 || exercise.setting) && (
        <div className="tips">
          <p className="tips__label">Darauf achten</p>
          <ol>
            {exercise.tips.map((tip, i) => (
              <li key={i}>
                <span className="tips__n num" aria-hidden="true">
                  {i + 1}
                </span>
                {tip}
              </li>
            ))}
          </ol>
          {exercise.setting && <p className="tips__setting">Gerät: {exercise.setting}</p>}
        </div>
      )}

      <button className={done ? 'btn btn--outline' : 'btn btn--primary'} onClick={toggleDone}>
        {done
          ? 'Doch nicht erledigt'
          : weight !== null
            ? 'Erledigt'
            : reps
              ? 'Wiederholungen eintragen'
              : 'Gewicht eintragen'}
      </button>
    </article>
  )
}
