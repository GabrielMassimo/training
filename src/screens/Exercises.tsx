import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, ChevronLeft, ChevronUp, Plus } from 'lucide-react'
import { db, isActive, WORKOUT_NAMES, type Exercise, type Unit, type WorkoutId } from '../db'
import {
  addFromCatalog,
  createExercise,
  moveExercise,
  removeExercise,
  restoreExercise,
  updateExercise,
} from '../actions'
import { AREA_NAMES, AREA_ORDER, CATALOG } from '../catalog'
import { ExerciseFigure } from '../ExerciseFigure'
import { formatAmount } from '../format'

/** Was im Bereich "Übungen" geöffnet ist. null = die Übersicht. */
export type ExercisesDetail =
  | null
  | { kind: 'edit'; id: string }
  | { kind: 'add'; workout: WorkoutId }
  | { kind: 'new'; workout: WorkoutId }

interface Props {
  detail: ExercisesDetail
  onSelect: (detail: ExercisesDetail) => void
}

const WORKOUTS: WorkoutId[] = ['upper', 'lower']

export function Exercises({ detail, onSelect }: Props) {
  const home = () => onSelect(null)
  if (detail?.kind === 'edit') return <EditExercise id={detail.id} onBack={home} />
  if (detail?.kind === 'add') {
    return (
      <AddExercise
        workout={detail.workout}
        onBack={home}
        onNew={() => onSelect({ kind: 'new', workout: detail.workout })}
      />
    )
  }
  if (detail?.kind === 'new') {
    return (
      <ExerciseForm
        workout={detail.workout}
        backLabel="Hinzufügen"
        onBack={() => onSelect({ kind: 'add', workout: detail.workout })}
        onSaved={home}
      />
    )
  }
  return <Overview onSelect={onSelect} />
}

/** "Zuletzt 47,5 kg" oder der Hinweis, dass es noch keinen Wert gibt */
function lastValue(exercise: Exercise): string {
  if (exercise.weight !== null) return `Zuletzt ${formatAmount(exercise.weight, exercise.unit)}`
  return exercise.unit === 'reps' ? 'Noch keine Wiederholungen' : 'Noch kein Gewicht'
}

/** Alle Übungen der beiden Workouts in ihrer Reihenfolge, mit Pfeilen zum Verschieben. */
function Overview({ onSelect }: { onSelect: (detail: ExercisesDetail) => void }) {
  const all = useLiveQuery(() => db.exercises.toArray(), [])
  if (!all) return null

  const active = all.filter(isActive)
  const listOf = (workout: WorkoutId) =>
    active.filter((e) => e.workout === workout).sort((a, b) => a.position - b.position)

  return (
    <main className="screen screen--tabs">
      <header className="home-head">
        <p className="sub num">{active.length === 1 ? '1 Übung' : `${active.length} Übungen`}</p>
        <h1>Übungen</h1>
      </header>

      <p className="sub">
        Tippe auf eine Übung, um sie zu bearbeiten. Die Pfeile ändern die Reihenfolge im Workout.
      </p>

      {WORKOUTS.map((workout) => {
        const list = listOf(workout)
        return (
          <section key={workout}>
            <h2 className="section-title">{WORKOUT_NAMES[workout]}</h2>
            {list.length === 0 && <p className="sub xrow__none">Noch keine Übung in diesem Workout.</p>}
            <ul>
              {list.map((exercise, i) => (
                <li key={exercise.id} className="xrow">
                  <button
                    className="xrow__main"
                    onClick={() => onSelect({ kind: 'edit', id: exercise.id })}
                    aria-label={`${exercise.name} bearbeiten`}
                  >
                    <ExerciseFigure id={exercise.id} size={40} placeholder />
                    <span className="xrow__text">
                      <span className="hrow__title">{exercise.name}</span>
                      <span className="sub num">{lastValue(exercise)}</span>
                    </span>
                  </button>
                  <button
                    className="xrow__move"
                    disabled={i === 0}
                    onClick={() => moveExercise(exercise.id, -1)}
                    aria-label={`${exercise.name} nach oben schieben`}
                  >
                    <ChevronUp size={20} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                  <button
                    className="xrow__move"
                    disabled={i === list.length - 1}
                    onClick={() => moveExercise(exercise.id, 1)}
                    aria-label={`${exercise.name} nach unten schieben`}
                  >
                    <ChevronDown size={20} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <button
              className="btn btn--outline xrow__add"
              onClick={() => onSelect({ kind: 'add', workout })}
              aria-label={`Übung zu ${WORKOUT_NAMES[workout]} hinzufügen`}
            >
              <Plus size={18} strokeWidth={1.5} aria-hidden="true" />
              Übung hinzufügen
            </button>
          </section>
        )
      })}
    </main>
  )
}

interface AddProps {
  workout: WorkoutId
  onBack: () => void
  onNew: () => void
}

/** Grundrepertoire zum Aufnehmen ins Workout, dazu früher entfernte Übungen und die eigene Übung. */
function AddExercise({ workout, onBack, onNew }: AddProps) {
  const all = useLiveQuery(() => db.exercises.toArray(), [])
  if (!all) return null

  const byId = new Map(all.map((e) => [e.id, e]))
  const removed = all
    .filter((e) => !isActive(e))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
  // Entfernte Übungen stehen oben unter "Früher dabei" und nicht noch einmal im Repertoire.
  const gone = new Set(removed.map((e) => e.id))
  const groups = AREA_ORDER[workout]
    .map((area) => ({
      area,
      items: CATALOG.filter((item) => item.area === area && !gone.has(item.id)),
    }))
    .filter((group) => group.items.length > 0)

  return (
    <main className="screen screen--tabs">
      <button className="back" onClick={onBack}>
        <ChevronLeft size={20} strokeWidth={1.5} aria-hidden="true" />
        Übungen
      </button>

      <header className="home-head">
        <p className="accent-label">{WORKOUT_NAMES[workout]}</p>
        <h1>Übung hinzufügen</h1>
      </header>

      <button className="btn btn--outline" onClick={onNew}>
        Eigene Übung anlegen
      </button>

      {removed.length > 0 && (
        <section>
          <h2 className="section-title">Früher dabei</h2>
          <ul>
            {removed.map((exercise) => (
              <li key={exercise.id} className="xrow">
                <div className="xrow__main">
                  <ExerciseFigure id={exercise.id} size={40} placeholder />
                  <span className="xrow__text">
                    <span className="hrow__title">{exercise.name}</span>
                    <span className="sub num">{lastValue(exercise)}</span>
                  </span>
                </div>
                <button
                  className="btn btn--quiet"
                  onClick={() => restoreExercise(exercise.id, workout)}
                  aria-label={`${exercise.name} wieder aufnehmen`}
                >
                  Aufnehmen
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {groups.map(({ area, items }) => (
        <section key={area}>
          <h2 className="section-title">{AREA_NAMES[area]}</h2>
          <ul>
            {items.map((item) => {
              const existing = byId.get(item.id)
              return (
                <li key={item.id} className="xrow">
                  <div className="xrow__main">
                    <ExerciseFigure id={item.id} size={40} placeholder />
                    <span className="xrow__text">
                      <span className="hrow__title">{item.name}</span>
                      {existing ? (
                        <span className="sub">Schon dabei · {WORKOUT_NAMES[existing.workout]}</span>
                      ) : (
                        item.unit === 'reps' && <span className="sub">mit Wiederholungen</span>
                      )}
                    </span>
                  </div>
                  {!existing && (
                    <button
                      className="btn btn--quiet"
                      onClick={() => addFromCatalog(item, workout)}
                      aria-label={`${item.name} hinzufügen`}
                    >
                      Hinzufügen
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </main>
  )
}

function EditExercise({ id, onBack }: { id: string; onBack: () => void }) {
  // undefined = wird noch geladen, null = Übung nicht (mehr) im Workout
  const exercise = useLiveQuery(
    () => db.exercises.get(id).then((e) => (e && isActive(e) ? e : null)),
    [id],
  )

  useEffect(() => {
    if (exercise === null) onBack()
  }, [exercise, onBack])

  if (!exercise) return null
  return (
    <ExerciseForm
      key={exercise.id}
      exercise={exercise}
      workout={exercise.workout}
      backLabel="Übungen"
      onBack={onBack}
      onSaved={onBack}
    />
  )
}

interface ChoiceProps<T extends string> {
  label: string
  value: T
  options: { id: T; label: string }[]
  onChange: (value: T) => void
}

/** Auswahl zwischen wenigen Möglichkeiten, nebeneinander als Knöpfe */
function Choice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  return (
    <div className="field" role="group" aria-label={label}>
      <span className="field__label" aria-hidden="true">
        {label}
      </span>
      <div className="seg">
        {options.map((option) => (
          <button
            key={option.id}
            className={option.id === value ? 'seg__item is-on' : 'seg__item'}
            aria-pressed={option.id === value}
            onClick={() => onChange(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

interface FormProps {
  /** Die Übung, die bearbeitet wird. Fehlt beim Anlegen einer eigenen Übung. */
  exercise?: Exercise
  workout: WorkoutId
  backLabel: string
  onBack: () => void
  onSaved: () => void
}

/** Formular für Name, Workout, Tipps und Geräte-Einstellung einer Übung. */
function ExerciseForm({ exercise, workout: initialWorkout, backLabel, onBack, onSaved }: FormProps) {
  const [name, setName] = useState(exercise?.name ?? '')
  const [workout, setWorkout] = useState<WorkoutId>(initialWorkout)
  const [unit, setUnit] = useState<Unit>(exercise?.unit ?? 'kg')
  const [tips, setTips] = useState<string[]>(() => [0, 1, 2].map((i) => exercise?.tips[i] ?? ''))
  const [setting, setSetting] = useState(exercise?.setting ?? '')
  const [nameMissing, setNameMissing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const panel = useRef<HTMLDivElement>(null)

  // Die Rückfrage klappt unten auf: ins Bild holen, damit nichts verdeckt ist.
  useEffect(() => {
    if (confirming) panel.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [confirming])

  // "Fertig" auf der Tastatur schließt nur die Tastatur. Gespeichert wird mit dem Knopf.
  const closeKeyboard = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    e.currentTarget.blur()
  }

  const save = async () => {
    if (name.trim() === '') {
      setNameMissing(true)
      return
    }
    const draft = { name, workout, tips, setting }
    if (exercise) await updateExercise(exercise.id, draft)
    else await createExercise(draft, unit)
    onSaved()
  }

  const remove = async () => {
    if (!exercise) return
    await removeExercise(exercise.id)
    onSaved()
  }

  return (
    <main className="screen screen--tabs">
      <button className="back" onClick={onBack}>
        <ChevronLeft size={20} strokeWidth={1.5} aria-hidden="true" />
        {backLabel}
      </button>

      <header className="home-head">
        <p className="accent-label">{exercise ? 'Übung bearbeiten' : 'Eigene Übung'}</p>
        <h1>{exercise ? exercise.name : 'Neue Übung'}</h1>
        {exercise && <p className="sub num">{lastValue(exercise)}</p>}
      </header>

      <div className="form">
        <label className="field">
          <span className="field__label">Name</span>
          <input
            className="input"
            value={name}
            maxLength={40}
            autoComplete="off"
            enterKeyHint="done"
            aria-invalid={nameMissing}
            onChange={(e) => {
              setName(e.target.value)
              setNameMissing(false)
            }}
            onKeyDown={closeKeyboard}
          />
          {nameMissing && (
            <span className="sub" role="alert">
              Bitte einen Namen eingeben.
            </span>
          )}
        </label>

        <Choice
          label="Workout"
          value={workout}
          options={WORKOUTS.map((id) => ({ id, label: WORKOUT_NAMES[id] }))}
          onChange={setWorkout}
        />

        {!exercise && (
          <Choice
            label="Festgehalten wird"
            value={unit}
            options={[
              { id: 'kg', label: 'Gewicht in kg' },
              { id: 'reps', label: 'Wiederholungen' },
            ]}
            onChange={setUnit}
          />
        )}

        <div className="field" role="group" aria-label="Darauf achten">
          <span className="field__label" aria-hidden="true">
            Darauf achten
          </span>
          {/* Mehrzeilig, damit auch ein längerer Tipp ganz zu lesen ist */}
          {tips.map((tip, i) => (
            <textarea
              key={i}
              className="input"
              rows={2}
              value={tip}
              maxLength={80}
              autoComplete="off"
              enterKeyHint="done"
              placeholder={`Tipp ${i + 1}`}
              aria-label={`Tipp ${i + 1}`}
              onChange={(e) => setTips(tips.map((t, j) => (j === i ? e.target.value : t)))}
              onKeyDown={closeKeyboard}
            />
          ))}
        </div>

        <label className="field">
          <span className="field__label">Geräte-Einstellung</span>
          <input
            className="input"
            value={setting}
            maxLength={40}
            autoComplete="off"
            enterKeyHint="done"
            placeholder="z. B. Sitz 4"
            onChange={(e) => setSetting(e.target.value)}
            onKeyDown={closeKeyboard}
          />
        </label>

        {confirming ? (
          <div className="panel" ref={panel} role="group" aria-label="Übung entfernen">
            <p className="panel__title">Übung entfernen?</p>
            <p className="sub">
              Sie verschwindet aus dem Workout. Bisherige Werte bleiben in Verlauf und Statistik.
            </p>
            <button className="btn btn--primary" onClick={remove}>
              Entfernen
            </button>
            <button className="btn btn--outline" onClick={() => setConfirming(false)}>
              Behalten
            </button>
          </div>
        ) : (
          <div className="form__actions">
            <button className="btn btn--primary" onClick={save}>
              {exercise ? 'Speichern' : 'Übung anlegen'}
            </button>
            <button className="btn btn--text" onClick={onBack}>
              Abbrechen
            </button>
            {exercise && (
              <button className="btn btn--text" onClick={() => setConfirming(true)}>
                Übung entfernen
              </button>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
