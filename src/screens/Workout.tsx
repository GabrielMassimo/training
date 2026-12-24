import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Minus, Plus } from 'lucide-react'
import { db, WORKOUT_NAMES, type Entry, type Exercise, type Session, type Unit } from '../db'
import { adjustWeight, countSet, cycleStep, isTrained, MAX_SETS, setDone, setWeight } from '../actions'
import { loadExercises, loadPlateaus } from '../queries'
import { Dialog } from '../Dialog'
import { Tally } from '../Enso'
import { ExerciseFigure } from '../ExerciseFigure'
import {
  fixedStep,
  formatAmount,
  formatClock,
  formatKg,
  formatSets,
  parseAmount,
  roundKg,
  unitLabel,
} from '../format'
import { tick } from '../haptic'
import { mainMuscles } from '../muscles'
import { RestBar, useRest } from '../RestBar'
import { WeightInput } from '../WeightInput'
import { Digits, DrawnCheck, Glide, useRoll } from '../motion'

/**
 * Nach dem Abhaken kann der Knopf der nächsten Übung unter dem Finger liegen. Ein zweiter Tipp so bald danach
 * und so nah (in Punkten) gilt nicht für sie. Wer zügig mehrere Übungen abhakt, trifft weiter unten und wird nicht gebremst.
 */
const DOUBLE_TAP_MS = 450
const DOUBLE_TAP_NEAR = 30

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
  // Wo das Gewicht seit mehreren Trainings gleich ist. Ändert sich während des Trainings nicht.
  const plateaus = useLiveQuery(() => loadPlateaus(session.workout), [session.workout])
  const { rest, start, shift, stop, undo } = useRest(session.id)
  /** Wann und auf welcher Höhe zuletzt eine Übung abgehakt wurde */
  const doneAt = useRef({ time: 0, y: 0 })
  // Ab der ersten Pause bleibt der Platz ihrer Leiste frei, siehe .wn-rest-gap.
  const paused = useRef(false)
  if (rest) paused.current = true
  // undefined = die App klappt automatisch die nächste offene Übung auf
  const [picked, setPicked] = useState<string | null | undefined>(undefined)
  const [ending, setEnding] = useState(false)
  const list = useRef<HTMLUListElement>(null)
  const curtain = useRef<HTMLDivElement>(null)
  const foot = useRef<HTMLElement>(null)

  if (!exercises || !entries) return null

  const entryOf = new Map(entries.map((e) => [e.exerciseId, e]))
  const doneCount = entries.filter((e) => e.done).length
  // Gezählte Sätze gelten auch dann, wenn das Abhaken vergessen wurde.
  const countedCount = entries.filter((e) => !e.done && isTrained(e)).length
  const saves = doneCount + countedCount > 0
  const nextOpen = exercises.find((ex) => !entryOf.get(ex.id)?.done)
  const openId = picked === undefined ? (nextOpen?.id ?? null) : picked

  // Erst schließt die Abfrage, dann blendet das Training aus oder fährt nach unten weg.
  const finish = () => {
    setEnding(false)
    stop()
    onFinish(session)
  }
  const discard = () => {
    setEnding(false)
    stop()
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
                    plateau={plateaus?.get(ex.id) ?? 0}
                    onSet={(set) => start(ex.id, set)}
                    onUndo={(set) => undo(ex.id, set)}
                    onCollapse={() => setPicked(null)}
                    onDone={(y) => {
                      doneAt.current = { time: Date.now(), y }
                      setPicked(undefined)
                    }}
                    tooSoon={(y) =>
                      Date.now() - doneAt.current.time < DOUBLE_TAP_MS &&
                      Math.abs(y - doneAt.current.y) < DOUBLE_TAP_NEAR
                    }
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

      {rest ? (
        <RestBar rest={rest} onShift={shift} onStop={stop} />
      ) : (
        paused.current && <div className="wn-rest-gap" aria-hidden="true" />
      )}

      {/* Die Abfrage liegt über dem Training. Übung, Gewicht und Scrollstand bleiben darunter stehen. */}
      {ending && (
        <Dialog
          sheet
          title={saves ? 'Workout beenden?' : 'Noch nichts erledigt'}
          onClose={() => setEnding(false)}
        >
          <p>
            {saves
              ? `${doneCount} von ${exercises.length} Übungen erledigt`
              : 'Ohne erledigte Übung wird nichts gespeichert.'}
          </p>
          {countedCount > 0 && (
            <p>
              {countedCount === 1
                ? 'Eine Übung mit gezählten Sätzen wird mitgespeichert.'
                : `${countedCount} Übungen mit gezählten Sätzen werden mitgespeichert.`}
            </p>
          )}
          <div className="wn-dialog__actions">
            {saves && (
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
      <Digits text={formatClock(now - startedAt)} />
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
const LONG_NAME = 11
const VERY_LONG_NAME = 16

/** Texte je nachdem, was eine Übung festhält */
const WORDS: Record<Unit, Record<'none' | 'less' | 'more' | 'field' | 'enter' | 'spoken' | 'missing', string>> = {
  kg: {
    none: 'Noch kein Gewicht eingetragen',
    less: 'Gewicht verringern',
    more: 'Gewicht erhöhen',
    field: 'Gewicht in Kilo',
    enter: 'Gewicht eingeben',
    spoken: 'Kilo',
    missing: 'Gewicht eintragen',
  },
  reps: {
    none: 'Noch keine Wiederholungen eingetragen',
    less: 'Eine Wiederholung weniger',
    more: 'Eine Wiederholung mehr',
    field: 'Wiederholungen',
    enter: 'Wiederholungen eingeben',
    spoken: 'Wiederholungen',
    missing: 'Wiederholungen eintragen',
  },
  sec: {
    none: 'Noch keine Zeit eingetragen',
    less: 'Fünf Sekunden kürzer',
    more: 'Fünf Sekunden länger',
    field: 'Gehaltene Sekunden',
    enter: 'Sekunden eingeben',
    spoken: 'Sekunden',
    missing: 'Zeit eintragen',
  },
}

function ExerciseCard({
  session,
  exercise,
  entry,
  active,
  plateau,
  onSet,
  onUndo,
  onCollapse,
  onDone,
  tooSoon,
}: {
  session: Session
  exercise: Exercise
  entry: Entry | undefined
  /** true = die Karte ist aufgeklappt. Nur dann bewegt sich die Figur. */
  active: boolean
  /** So viele Trainings in Folge war das Gewicht gleich. 0 = zu wenige für einen Vorschlag. */
  plateau: number
  /** Ein Satz ist fertig, die Pause beginnt. Bekommt die Nummer des Satzes. */
  onSet: (set: number) => void
  /** Der Satz mit dieser Nummer ist zurückgenommen, dann braucht es auch seine Pause nicht mehr. */
  onUndo: (set: number) => void
  onCollapse: () => void
  /** Abgehakt, mit der Höhe des Tipps auf dem Bildschirm */
  onDone: (y: number) => void
  /** true = Eben erst wurde an dieser Stelle die Übung davor abgehakt, ein zweiter Tipp gilt nicht für diese hier. */
  tooSoon: (y: number) => boolean
}) {
  const [editing, setEditing] = useState(false)
  const weight = entry?.weight ?? exercise.weight
  const done = entry?.done ?? false
  const sets = entry?.sets ?? 0
  const valueRef = useRoll<HTMLSpanElement>(weight)

  /** Eben eingetippt. Bis der Wert aus der Datenbank zurückkommt, zeigt der Bildschirm noch den alten. */
  const typed = useRef(false)

  // Eine zugeklappte Karte merkt sich keine offene Eingabe.
  useEffect(() => {
    if (!active) setEditing(false)
  }, [active])

  // Übungen mit dem eigenen Körpergewicht: statt kg zählen Wiederholungen oder gehaltene Sekunden.
  const { unit = 'kg' } = exercise
  const words = WORDS[unit]
  const step = fixedStep(unit) ?? exercise.step
  // Seit mehreren Trainings gleich, und heute noch nicht verstellt: Zeit für etwas mehr.
  const more = plateau > 0 && !done && weight === exercise.weight ? roundKg((weight ?? 0) + step) : null
  const muscles = mainMuscles(exercise.id)

  const change = (delta: number) => {
    tick()
    void adjustWeight(session, exercise, delta)
  }

  const commit = (text: string) => {
    const value = parseAmount(text, exercise.unit)
    if (value !== null) {
      typed.current = true
      void setWeight(session, exercise, value)
    }
    setEditing(false)
  }

  const toggleDone = async (y: number) => {
    if (!done && tooSoon(y)) return
    tick()
    const saved = await setDone(session, exercise, !done)
    if (!saved) {
      // Ohne Gewicht lässt sich nichts abhaken: erst die Eingabe öffnen.
      setEditing(true)
      return
    }
    if (!done) onDone(y)
  }

  const finishSet = () => {
    if (weight === null && !typed.current) {
      setEditing(true)
      return
    }
    tick()
    // Die Pause beginnt noch im Tipp, sonst bleibt der Ton am iPhone aus.
    onSet(Math.min(MAX_SETS, sets + 1))
    void countSet(session, exercise, 1)
  }

  const shown = weight !== null ? formatKg(weight) : '–'
  const longest = Math.max(...exercise.name.split(/[\s-]+/).map((word) => word.length))
  const nameSize =
    longest >= VERY_LONG_NAME ? 'is-xlong' : longest >= LONG_NAME ? 'is-long' : undefined

  return (
    <article className="wn-wk-active">
      <div className="wn-wk-move">
        <div>
          <h2 className={nameSize}>
            <button type="button" onClick={onCollapse} aria-expanded="true">
              {exercise.name}
            </button>
          </h2>
          {muscles && <p className="wn-wk-muscles">{muscles}</p>}
        </div>
        <ExerciseFigure id={exercise.id} size={150} animated={active} />
      </div>

      {/* Zeile unter dem Namen: letzter Wert links, Schrittweite rechts */}
      <div className="wn-wk-meta">
        {more !== null && exercise.weight !== null ? (
          <button
            type="button"
            className="wn-wk-more"
            onClick={() => void setWeight(session, exercise, more)}
          >
            <span>
              Zuletzt {formatAmount(exercise.weight)}, {plateau}-mal in Folge
            </span>
            <span>Heute {formatAmount(more)}</span>
          </button>
        ) : (
          <p className="wn-detail">
            {exercise.weight !== null ? `Zuletzt ${formatAmount(exercise.weight, unit)}` : words.none}
          </p>
        )}
        {unit === 'kg' && (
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
          aria-label={words.less}
        >
          <Minus size={24} strokeWidth={1.5} aria-hidden="true" />
        </button>
        {editing ? (
          <WeightInput
            initial={weight !== null ? formatKg(weight) : ''}
            onCommit={commit}
            onCancel={() => setEditing(false)}
            label={words.field}
            whole={unit !== 'kg'}
          />
        ) : (
          <button
            type="button"
            className={shown.length > 5 ? 'wn-wk-mass is-long' : 'wn-wk-mass'}
            onClick={() => setEditing(true)}
            aria-label={
              weight === null
                ? words.enter
                : `${formatKg(weight)} ${words.spoken}. Tippen, um den Wert direkt einzugeben.`
            }
          >
            <span ref={valueRef} className="wn-wk-number">
              {shown}
            </span>
            <small>{unitLabel(unit)}</small>
          </button>
        )}
        <button
          type="button"
          className="wn-round"
          onClick={() => change(step)}
          aria-label={words.more}
        >
          <Plus size={24} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      {/* Sätze mitzählen ist freiwillig: ein Pinselstrich je Satz, danach läuft die Pausenuhr. */}
      <div className="wn-wk-sets">
        {sets > 0 ? (
          <button
            type="button"
            className="wn-wk-tally"
            onClick={() => {
              onUndo(sets)
              void countSet(session, exercise, -1)
            }}
            aria-label={`${formatSets(sets)}. Tippen, um einen zurückzunehmen.`}
          >
            <Tally count={sets} />
          </button>
        ) : (
          <p className="wn-detail">Sätze mitzählen</p>
        )}
        <button type="button" className="wn-chip" onClick={finishSet} disabled={sets >= MAX_SETS}>
          Satz fertig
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

      <button type="button" className={done ? 'wn-secondary' : 'wn-primary'} onClick={(e) => void toggleDone(e.clientY)}>
        {done
          ? 'Doch nicht erledigt'
          : weight !== null
            ? 'Erledigt'
            : words.missing}
      </button>
    </article>
  )
}
