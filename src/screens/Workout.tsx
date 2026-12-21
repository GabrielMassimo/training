import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Minus, Plus } from 'lucide-react'
import { db, WORKOUT_NAMES, type Entry, type Exercise, type Session } from '../db'
import { adjustWeight, cycleStep, setDone, setWeight } from '../actions'
import { loadExercises } from '../queries'
import { Dialog } from '../Dialog'
import { ExerciseFigure } from '../ExerciseFigure'
import { formatAmount, formatClock, formatKg, parseAmount, unitLabel } from '../format'
import { WeightInput } from '../WeightInput'
import { DrawnCheck, Glide, useRoll } from '../motion'

interface Props {
  session: Session
  /** true = eben über „Training starten" geöffnet: die Übungen erscheinen nacheinander */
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
  const list = useRef<HTMLUListElement>(null)
  const curtain = useRef<HTMLDivElement>(null)
  const foot = useRef<HTMLElement>(null)

  if (!exercises || !entries) return null

  const entryOf = new Map(entries.map((e) => [e.exerciseId, e]))
  const doneCount = entries.filter((e) => e.done).length
  const nextOpen = exercises.find((ex) => !entryOf.get(ex.id)?.done)
  const openId = picked === undefined ? (nextOpen?.id ?? null) : picked

  // Erst schließt die Abfrage, dann blendet das Training aus oder fährt nach unten weg.
  const finish = () => {
    setEnding(false)
    onFinish(session)
  }
  const discard = () => {
    setEnding(false)
    onDiscard(session)
  }

  return (
    <main className="wn wn-workout">
      <header className="wn-wk-head">
        <div>
          <p className="wn-wk-plan">{WORKOUT_NAMES[session.workout]}</p>
          <p className="wn-detail">
            {doneCount} von {exercises.length} erledigt
          </p>
        </div>
        <Clock startedAt={session.startedAt} />
        {/* Fortschritt auf der Linie unter dem Kopf: wächst mit jeder erledigten Übung */}
        <span className="wn-wk-progress" aria-hidden="true">
          <span
            style={{ transform: `scaleX(${exercises.length > 0 ? doneCount / exercises.length : 0})` }}
          />
        </span>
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
        <ul ref={list} className={fresh ? 'wn-wk-list is-fresh' : 'wn-wk-list'}>
          {exercises.map((ex, i) => {
            const open = openId === ex.id
            return (
              <li key={ex.id} className="item" style={{ '--i': Math.min(i, 8) } as CSSProperties}>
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

        <footer className="wn-wk-foot" ref={foot}>
          <button type="button" className="wn-quiet" onClick={() => setEnding(true)}>
            Workout beenden
          </button>
        </footer>
      </Glide>

      {/* Die Abfrage liegt über dem Training. Übung, Gewicht und Scrollstand bleiben darunter stehen. */}
      {ending && (
        <Dialog
          sheet
          title={doneCount > 0 ? 'Workout beenden?' : 'Noch nichts erledigt'}
          onClose={() => setEnding(false)}
        >
          <p>
            {doneCount > 0
              ? `${doneCount} von ${exercises.length} Übungen erledigt`
              : 'Ohne erledigte Übung wird nichts gespeichert.'}
          </p>
          <div className="wn-dialog__actions">
            {doneCount > 0 && (
              <button type="button" className="wn-primary" onClick={finish}>
                Beenden und speichern
              </button>
            )}
            <button type="button" className="wn-secondary" onClick={() => setEnding(false)}>
              Weiter trainieren
            </button>
            <button type="button" className="wn-quiet" onClick={discard}>
              Workout verwerfen
            </button>
          </div>
        </Dialog>
      )}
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
    <p className="wn-wk-clock" role="timer" aria-label="Trainingsdauer">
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
    <button
      type="button"
      className={done ? 'wn-wk-row is-done' : 'wn-wk-row'}
      onClick={onOpen}
      aria-expanded="false"
    >
      <ExerciseFigure id={exercise.id} size={40} placeholder />
      <span className="wn-wk-name">
        {exercise.name}
        {done && <DrawnCheck className="wn-tick" size={20} strokeWidth={2} label="Erledigt" />}
      </span>
      <span className="wn-wk-value">
        {weight !== null ? formatAmount(weight, exercise.unit) : '–'}
      </span>
    </button>
  )
}

/**
 * Der Name der offenen Übung steht neben der Figur. Ab so vielen Zeichen im längsten Wort
 * wird er kleiner gesetzt, damit das Wort nicht mitten durchbricht.
 */
const LONG_NAME = 13
const VERY_LONG_NAME = 16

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

  const shown = weight !== null ? formatKg(weight) : '–'
  const longest = Math.max(...exercise.name.split(/[\s-]+/).map((word) => word.length))
  const nameSize =
    longest >= VERY_LONG_NAME ? 'is-xlong' : longest >= LONG_NAME ? 'is-long' : undefined

  return (
    <article className="wn-wk-active">
      <div className="wn-wk-move">
        <h2 className={nameSize}>
          <button type="button" onClick={onCollapse} aria-expanded="true">
            {exercise.name}
          </button>
        </h2>
        <ExerciseFigure id={exercise.id} size={120} animated={active} />
      </div>

      {/* Zeile unter dem Namen: letzter Wert links, Schrittweite rechts */}
      <div className="wn-wk-meta">
        <p className="wn-detail">
          {exercise.weight !== null
            ? `Zuletzt ${formatAmount(exercise.weight, exercise.unit)}`
            : reps
              ? 'Noch keine Wiederholungen eingetragen'
              : 'Noch kein Gewicht eingetragen'}
        </p>
        {!reps && (
          <button
            type="button"
            className="wn-wk-step"
            onClick={() => cycleStep(exercise)}
            aria-label={`Schrittweite ${formatKg(exercise.step)} Kilo. Tippen zum Ändern.`}
          >
            {formatKg(exercise.step)} kg
          </button>
        )}
      </div>

      <div className="wn-stepper">
        <button
          type="button"
          className="wn-round"
          onClick={() => change(-step)}
          aria-label={reps ? 'Eine Wiederholung weniger' : 'Gewicht verringern'}
        >
          <Minus size={24} strokeWidth={1.5} aria-hidden="true" />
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
            type="button"
            className={shown.length > 5 ? 'wn-wk-mass is-long' : 'wn-wk-mass'}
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
            <span ref={valueRef} className="wn-wk-number">
              {shown}
            </span>
            <small>{unitLabel(exercise.unit)}</small>
          </button>
        )}
        <button
          type="button"
          className="wn-round"
          onClick={() => change(step)}
          aria-label={reps ? 'Eine Wiederholung mehr' : 'Gewicht erhöhen'}
        >
          <Plus size={24} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      {(exercise.tips.length > 0 || exercise.setting) && (
        <div className="wn-wk-tips">
          <h3>Darauf achten</h3>
          {exercise.tips.length > 0 && (
            <ul>
              {exercise.tips.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
          )}
          {exercise.setting && <p>Gerät: {exercise.setting}</p>}
        </div>
      )}

      <button type="button" className={done ? 'wn-secondary' : 'wn-primary'} onClick={toggleDone}>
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
