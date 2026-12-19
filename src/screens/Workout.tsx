import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Minus, Plus } from 'lucide-react'
import { db, WORKOUT_NAMES, type Entry, type Exercise, type Session } from '../db'
import { adjustWeight, cycleStep, discardWorkout, setDone, setWeight } from '../actions'
import { formatClock, formatKg, parseKg } from '../format'

interface Props {
  session: Session
  onFinish: (session: Session) => void
}

export function Workout({ session, onFinish }: Props) {
  const exercises = useLiveQuery(
    () => db.exercises.where('workout').equals(session.workout).sortBy('position'),
    [session.workout],
  )
  const entries = useLiveQuery(
    () => db.entries.where('sessionId').equals(session.id).toArray(),
    [session.id],
  )
  // undefined = die App klappt automatisch die nächste offene Übung auf
  const [picked, setPicked] = useState<string | null | undefined>(undefined)
  const [ending, setEnding] = useState(false)
  const endPanel = useRef<HTMLDivElement>(null)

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
      </header>

      <ul className="exercise-list">
        {exercises.map((ex) => (
          <li key={ex.id}>
            {openId === ex.id ? (
              <ExerciseCard
                session={session}
                exercise={ex}
                entry={entryOf.get(ex.id)}
                onCollapse={() => setPicked(null)}
                onDone={() => setPicked(undefined)}
              />
            ) : (
              <ExerciseRow exercise={ex} entry={entryOf.get(ex.id)} onOpen={() => setPicked(ex.id)} />
            )}
          </li>
        ))}
      </ul>

      <footer className="workout-foot">
        {ending ? (
          <div className="end-panel" ref={endPanel} role="group" aria-label="Workout beenden">
            <p className="end-panel__title">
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
            <button className="btn btn--text" onClick={() => discardWorkout(session)}>
              Workout verwerfen
            </button>
          </div>
        ) : (
          <button className="btn btn--outline" onClick={() => setEnding(true)}>
            Workout beenden
          </button>
        )}
      </footer>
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
        {done && <Check className="row__check" size={18} strokeWidth={1.75} aria-label="Erledigt" />}
        {exercise.name}
      </span>
      <span className="row__weight num">{weight !== null ? `${formatKg(weight)} kg` : '–'}</span>
    </button>
  )
}

function ExerciseCard({
  session,
  exercise,
  entry,
  onCollapse,
  onDone,
}: {
  session: Session
  exercise: Exercise
  entry: Entry | undefined
  onCollapse: () => void
  onDone: () => void
}) {
  const [editing, setEditing] = useState(false)
  const weight = entry?.weight ?? exercise.weight
  const done = entry?.done ?? false

  const change = (delta: number) => adjustWeight(session, exercise, delta)

  const commit = (text: string) => {
    const value = parseKg(text)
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
        <button
          className="chip num"
          onClick={() => cycleStep(exercise)}
          aria-label={`Schrittweite ${formatKg(exercise.step)} Kilo. Tippen zum Ändern.`}
        >
          Schritt {formatKg(exercise.step)} kg
        </button>
      </div>

      <p className="sub num">
        {exercise.weight !== null
          ? `Zuletzt ${formatKg(exercise.weight)} kg`
          : 'Noch kein Gewicht eingetragen'}
      </p>

      <div className="stepper">
        <button
          className="round"
          onClick={() => change(-exercise.step)}
          aria-label="Gewicht verringern"
        >
          <Minus size={22} strokeWidth={1.5} aria-hidden="true" />
        </button>
        {editing ? (
          <WeightInput
            initial={weight !== null ? formatKg(weight) : ''}
            onCommit={commit}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <button
            className="weight"
            onClick={() => setEditing(true)}
            aria-label={
              weight !== null
                ? `${formatKg(weight)} Kilo. Tippen, um das Gewicht direkt einzugeben.`
                : 'Gewicht eingeben'
            }
          >
            <span className="weight__value num">{weight !== null ? formatKg(weight) : '–'}</span>
            <span className="weight__unit">kg</span>
          </button>
        )}
        <button className="round" onClick={() => change(exercise.step)} aria-label="Gewicht erhöhen">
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
        {done ? 'Doch nicht erledigt' : weight === null ? 'Gewicht eintragen' : 'Erledigt'}
      </button>
    </article>
  )
}

function WeightInput({
  initial,
  onCommit,
  onCancel,
}: {
  initial: string
  onCommit: (text: string) => void
  onCancel: () => void
}) {
  const [text, setText] = useState(initial)
  const cancelled = useRef(false)
  return (
    <input
      className="weight-input num"
      inputMode="decimal"
      enterKeyHint="done"
      autoFocus
      value={text}
      placeholder="0"
      aria-label="Gewicht in Kilo"
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={() => {
        if (!cancelled.current) onCommit(text)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          cancelled.current = true
          onCancel()
        }
      }}
    />
  )
}
