import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, Menu, Plus, Trash2 } from 'lucide-react'
import { db, isActive, WORKOUT_NAMES, type Exercise, type Unit, type WorkoutId } from '../db'
import {
  addFromCatalog,
  createExercise,
  placeExercise,
  removeExercise,
  restoreExercise,
  updateExercise,
} from '../actions'
import { AREA_NAMES, AREA_ORDER, CATALOG } from '../catalog'
import { Dialog } from '../Dialog'
import { ExerciseFigure } from '../ExerciseFigure'
import { formatAmount } from '../format'
import { mainMuscles } from '../muscles'
import { arrowStep, useReorder } from '../useReorder'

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
  // Die Übungen laden hier und nicht erst in der Übersicht. So steht sie beim Zurückkommen
  // sofort wieder da, und die Seite kann an ihre alte Stelle zurück (siehe src/App.tsx).
  const all = useLiveQuery(() => db.exercises.toArray(), [])

  const home = () => onSelect(null)
  if (detail?.kind === 'edit') return <EditExercise id={detail.id} onBack={home} />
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
  if (!all) return null
  if (detail?.kind === 'add') {
    return (
      <AddExercise
        all={all}
        workout={detail.workout}
        onBack={home}
        onNew={() => onSelect({ kind: 'new', workout: detail.workout })}
      />
    )
  }
  return <Overview all={all} onSelect={onSelect} />
}

/** "Zuletzt 47,5 kg" oder der Hinweis, dass es noch keinen Wert gibt */
function lastValue(exercise: Exercise): string {
  if (exercise.weight !== null) return `Zuletzt ${formatAmount(exercise.weight, exercise.unit)}`
  return { kg: 'Noch kein Gewicht', reps: 'Noch keine Wiederholungen', sec: 'Noch keine Zeit' }[
    exercise.unit ?? 'kg'
  ]
}

/** Kennungen der Übungen je Workout, in ihrer Reihenfolge */
type Order = Record<WorkoutId, string[]>

/** Alle Übungen der beiden Workouts in ihrer Reihenfolge: ziehen zum Verschieben, Papierkorb zum Entfernen. */
function Overview({
  all,
  onSelect,
}: {
  all: Exercise[]
  onSelect: (detail: ExercisesDetail) => void
}) {
  const active = new Map(all.filter(isActive).map((e) => [e.id, e]))
  const idsOf = (workout: WorkoutId) =>
    [...active.values()]
      .filter((e) => e.workout === workout)
      .sort((a, b) => a.position - b.position)
      .map((e) => e.id)

  // Die neue Ordnung gilt sofort. Das Speichern dauert einen Moment, bis dahin steht sie hier.
  const [pending, setPending] = useState<Order | null>(null)
  useEffect(() => setPending(null), [all])
  const order: Order = pending ?? { upper: idsOf('upper'), lower: idsOf('lower') }
  const listOf = (workout: WorkoutId) =>
    order[workout].flatMap((id) => active.get(id) ?? [])

  const [removing, setRemoving] = useState<Exercise | null>(null)

  const without = (id: string): Order => ({
    upper: order.upper.filter((x) => x !== id),
    lower: order.lower.filter((x) => x !== id),
  })

  // Klappt das Speichern nicht, steht wieder die alte Ordnung da.
  const store = (saving: Promise<void>) => {
    saving.catch((error) => {
      console.error(error)
      setPending(null)
    })
  }

  const place = (id: string, workout: WorkoutId, index: number) => {
    const next = without(id)
    next[workout].splice(index, 0, id)
    setPending(next)
    store(placeExercise(id, workout, index))
  }

  const { area, lifted, hold, grab, settle } = useReorder((id, list, index) =>
    place(id, WORKOUTS[list], index),
  )

  const remove = (id: string) => {
    settle(() => {
      setRemoving(null)
      setPending(without(id))
    })
    store(removeExercise(id))
  }

  return (
    <main className={lifted ? 'wn wn-page is-sorting' : 'wn wn-page'} {...area}>
      <header className="wn-page-head">
        <h1 className="wn-title">Übungen</h1>
        <p className="wn-detail">Zum Verschieben am Griff ziehen oder die Übung gedrückt halten.</p>
      </header>

      {WORKOUTS.map((workout, w) => {
        const list = listOf(workout)
        // Knopf und Überschrift zwischen den beiden Listen rücken beim Verschieben mit.
        const between = (name: string, here: boolean) => (here ? { 'data-between': name } : {})
        return (
          <section key={workout} className="wn-xgroup">
            <h2 className="wn-heading" {...between('heading', w > 0)}>
              {WORKOUT_NAMES[workout]}
            </h2>
            {list.length === 0 && (
              <p className="wn-detail wn-xnone">Noch keine Übung in diesem Workout.</p>
            )}
            <ul className="wn-list">
              {list.map((exercise, i) => (
                // Ein Tipp auf die Zeile öffnet das Bearbeiten, gedrückt halten löst sie zum Verschieben.
                <li
                  key={exercise.id}
                  data-row={exercise.id}
                  className={lifted === exercise.id ? 'wn-xrow is-lifted' : 'wn-xrow'}
                >
                  <button
                    type="button"
                    className="wn-xrow__main"
                    onPointerDown={hold(exercise.id)}
                    onClick={() => onSelect({ kind: 'edit', id: exercise.id })}
                    aria-label={`${exercise.name} bearbeiten`}
                  >
                    <ExerciseFigure id={exercise.id} size={40} placeholder />
                    <span className="wn-copy">
                      <span className="wn-name">{exercise.name}</span>
                      <span className="wn-detail">{lastValue(exercise)}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="wn-icon wn-xrow__tool"
                    onClick={() => setRemoving(exercise)}
                    aria-haspopup="dialog"
                    aria-label={`${exercise.name} entfernen`}
                  >
                    <Trash2 size={20} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="wn-icon wn-xrow__tool wn-xrow__grip"
                    onPointerDown={grab(exercise.id)}
                    onKeyDown={(event) => {
                      const step = arrowStep(event)
                      if (step === null) return
                      event.preventDefault()
                      const to = i + step
                      if (to < 0 || to >= list.length) return
                      settle(() => place(exercise.id, workout, to))
                    }}
                    aria-label={`${exercise.name} verschieben, Platz ${i + 1} von ${list.length}. Ziehen oder Pfeiltasten.`}
                  >
                    <Menu size={22} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="wn-xadd"
              {...between('add', w === 0)}
              onClick={() => onSelect({ kind: 'add', workout })}
              aria-label={`Übung zu ${WORKOUT_NAMES[workout]} hinzufügen`}
            >
              <Plus size={26} strokeWidth={1.5} aria-hidden="true" />
              Übung hinzufügen
            </button>
          </section>
        )
      })}

      {removing && (
        <RemoveDialog
          name={removing.name}
          onRemove={() => remove(removing.id)}
          onClose={() => setRemoving(null)}
        />
      )}
    </main>
  )
}

/** Rückfrage vor dem Entfernen, in der Übersicht und beim Bearbeiten dieselbe. */
function RemoveDialog({
  name,
  onRemove,
  onClose,
}: {
  name: string
  onRemove: () => void
  onClose: () => void
}) {
  return (
    <Dialog sheet title={`${name} entfernen?`} onClose={onClose}>
      <p>Die Übung verschwindet aus dem Workout. Bisherige Werte bleiben in Verlauf und Statistik.</p>
      <div className="wn-dialog__actions">
        <button type="button" className="wn-primary" onClick={onRemove}>
          Entfernen
        </button>
        <button type="button" className="wn-secondary" onClick={onClose}>
          Behalten
        </button>
      </div>
    </Dialog>
  )
}

interface AddProps {
  all: Exercise[]
  workout: WorkoutId
  onBack: () => void
  onNew: () => void
}

/** Grundrepertoire zum Aufnehmen ins Workout, dazu früher entfernte Übungen und die eigene Übung. */
function AddExercise({ all, workout, onBack, onNew }: AddProps) {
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
    <main className="wn wn-page">
      <button type="button" className="wn-back" onClick={onBack}>
        <ChevronLeft size={24} strokeWidth={1.5} aria-hidden="true" />
        Übungen
      </button>

      <header className="wn-page-head">
        <p className="wn-detail">{WORKOUT_NAMES[workout]}</p>
        <h1 className="wn-title wn-title--detail">Übung hinzufügen</h1>
      </header>

      <button type="button" className="wn-xown" onClick={onNew} aria-label="Eigene Übung anlegen">
        <span className="wn-label">Eigene Übung</span>
        <Plus size={26} strokeWidth={1.5} aria-hidden="true" />
      </button>

      {removed.length > 0 && (
        <section className="wn-group">
          <h2 className="wn-label">Früher dabei</h2>
          <ul className="wn-list">
            {removed.map((exercise) => (
              <li key={exercise.id} className="wn-xrow">
                <div className="wn-xrow__main">
                  <ExerciseFigure id={exercise.id} size={40} placeholder />
                  <span className="wn-copy">
                    <span className="wn-name wn-name--plain">{exercise.name}</span>
                    <span className="wn-detail">{lastValue(exercise)}</span>
                  </span>
                </div>
                <button
                  type="button"
                  className="wn-icon"
                  onClick={() => restoreExercise(exercise.id, workout)}
                  aria-label={`${exercise.name} wieder aufnehmen`}
                >
                  <Plus size={26} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {groups.map(({ area, items }) => (
        <section key={area} className="wn-group">
          <h2 className="wn-label">{AREA_NAMES[area]}</h2>
          <ul className="wn-list">
            {items.map((item) => {
              const existing = byId.get(item.id)
              return (
                <li key={item.id} className="wn-xrow">
                  <div className="wn-xrow__main">
                    <ExerciseFigure id={item.id} size={40} placeholder />
                    <span className="wn-copy">
                      <span className="wn-name wn-name--plain">{item.name}</span>
                      {existing ? (
                        <span className="wn-detail">
                          Schon dabei · {WORKOUT_NAMES[existing.workout]}
                        </span>
                      ) : (
                        <span className="wn-detail">
                          {mainMuscles(item.id)}
                          {item.unit === 'reps' && ' · nach Wiederholungen'}
                          {item.unit === 'sec' && ' · nach Zeit'}
                        </span>
                      )}
                    </span>
                  </div>
                  {!existing && (
                    <button
                      type="button"
                      className="wn-icon"
                      onClick={() => addFromCatalog(item, workout)}
                      aria-label={`${item.name} hinzufügen`}
                    >
                      <Plus size={26} strokeWidth={1.5} aria-hidden="true" />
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

/** Auswahl zwischen wenigen Möglichkeiten: runde Felder nebeneinander, eines ist gewählt. */
function Choice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  const name = useId()
  return (
    <fieldset className="wn-choice">
      <legend className="wn-label">{label}</legend>
      <div className="wn-choice__options">
        {options.map((option) => (
          <label key={option.id} className="wn-radio">
            <input
              type="radio"
              name={name}
              checked={option.id === value}
              onChange={() => onChange(option.id)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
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
  const nameField = useRef<HTMLInputElement>(null)
  const [confirming, setConfirming] = useState(false)

  // "Fertig" auf der Tastatur schließt nur die Tastatur. Gespeichert wird mit dem Knopf.
  const closeKeyboard = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    e.currentTarget.blur()
  }

  const save = async () => {
    if (name.trim() === '') {
      setNameMissing(true)
      // Der Knopf steht am Ende der Seite, das Feld am Anfang. Ohne das sähe man den Hinweis nicht.
      nameField.current?.focus({ preventScroll: true })
      nameField.current?.scrollIntoView({ block: 'center' })
      return
    }
    const draft = { name, workout, tips, setting }
    if (exercise) await updateExercise(exercise.id, draft)
    else await createExercise(draft, unit)
    onSaved()
  }

  const remove = async () => {
    if (!exercise) return
    setConfirming(false)
    await removeExercise(exercise.id)
    onSaved()
  }

  return (
    <main className="wn wn-page">
      <button type="button" className="wn-back" onClick={onBack}>
        <ChevronLeft size={24} strokeWidth={1.5} aria-hidden="true" />
        {backLabel}
      </button>

      <header className="wn-page-head">
        <p className="wn-detail">{exercise ? 'Übung bearbeiten' : 'Eigene Übung'}</p>
        <h1 className="wn-title wn-title--detail">{exercise ? exercise.name : 'Neue Übung'}</h1>
        {exercise && <p className="wn-detail">{lastValue(exercise)}</p>}
      </header>

      <div className="wn-form">
        <label className="wn-field">
          <span className="wn-label">Name</span>
          <input
            ref={nameField}
            className="wn-input"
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
            <span className="wn-detail" role="alert">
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

        {/* Die Einheit lässt sich später nicht mehr ändern, deshalb nur beim Anlegen. */}
        {!exercise && (
          <Choice
            label="Festgehalten wird"
            value={unit}
            options={[
              { id: 'kg', label: 'Gewicht' },
              { id: 'reps', label: 'Wiederholungen' },
              { id: 'sec', label: 'Zeit' },
            ]}
            onChange={setUnit}
          />
        )}

        <div className="wn-field" role="group" aria-label="Darauf achten">
          <span className="wn-label" aria-hidden="true">
            Darauf achten
          </span>
          {/* Mehrzeilig, damit auch ein längerer Tipp ganz zu lesen ist */}
          {tips.map((tip, i) => (
            <textarea
              key={i}
              className="wn-input"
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

        <label className="wn-field">
          <span className="wn-label">Geräte-Einstellung</span>
          <input
            className="wn-input"
            value={setting}
            maxLength={40}
            autoComplete="off"
            enterKeyHint="done"
            placeholder="z. B. Sitz 4"
            onChange={(e) => setSetting(e.target.value)}
            onKeyDown={closeKeyboard}
          />
        </label>

        <div className="wn-form__actions">
          <button type="button" className="wn-primary" onClick={save}>
            {exercise ? 'Speichern' : 'Übung anlegen'}
          </button>
          {exercise ? (
            <button type="button" className="wn-quiet" onClick={() => setConfirming(true)}>
              Übung entfernen
            </button>
          ) : (
            <button type="button" className="wn-quiet" onClick={onBack}>
              Abbrechen
            </button>
          )}
        </div>
      </div>

      {confirming && exercise && (
        <RemoveDialog
          name={exercise.name}
          onRemove={remove}
          onClose={() => setConfirming(false)}
        />
      )}
    </main>
  )
}
