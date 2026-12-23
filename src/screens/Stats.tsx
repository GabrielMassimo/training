import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { WORKOUT_NAMES, type BodyWeight, type WorkoutId } from '../db'
import { deleteBodyWeight } from '../actions'
import {
  loadBodyWeights,
  loadMuscles,
  loadStats,
  loadTrend,
  WEEK_GOAL,
  type DurationItem,
  type ExerciseTrend,
  type MuscleWork,
  type Stats as StatsData,
  type WeekCount,
} from '../queries'
import { BarChart, LineChart, Sparkline, barScale, lineScale } from '../charts'
import { Dialog } from '../Dialog'
import { ExerciseFigure } from '../ExerciseFigure'
import { MuscleView } from '../MuscleView'
import { mainMuscles } from '../muscles'
import {
  formatAmount,
  formatDay,
  formatDecimal,
  formatDelta,
  formatKg,
  formatLastTime,
  formatMinutes,
  formatShortDate,
  toMinutes,
  unitLabel,
} from '../format'

/** Was in der Statistik geöffnet ist. null = die Übersicht. */
export type StatsDetail = null | { kind: 'exercise'; id: string } | { kind: 'body' }

interface Props {
  detail: StatsDetail
  onSelect: (detail: StatsDetail) => void
}

export function Stats({ detail, onSelect }: Props) {
  // Die Zahlen laden hier und nicht erst in der Übersicht. So steht sie beim Zurückkommen
  // sofort wieder da, und die Seite kann an ihre alte Stelle zurück (siehe src/App.tsx).
  const stats = useLiveQuery(loadStats, [])
  const body = useLiveQuery(loadBodyWeights, [])
  const muscles = useLiveQuery(loadMuscles, [])

  const back = () => onSelect(null)
  if (detail?.kind === 'exercise') return <ExerciseDetail exerciseId={detail.id} onBack={back} />
  if (detail?.kind === 'body') return <BodyDetail onBack={back} />
  if (!stats || !body || !muscles) return null
  return <Overview stats={stats} body={body} muscles={muscles} onSelect={onSelect} />
}

const countTrainings = (n: number) =>
  n === 0 ? 'kein Training' : n === 1 ? '1 Training' : `${n} Trainings`

/** Ein Wert in der Gewichtskurve. t = null heißt: von vor der App, ohne Datum. */
interface CurvePoint {
  key: string
  /** Waagerechte Lage im Diagramm, 0 bis 100 */
  x: number
  weight: number
  t: number | null
}

interface DatedValue {
  key: string
  t: number
  weight: number
}

/**
 * Legt Werte nebeneinander: links die von vor der App (ohne Datum) in gleichen
 * Abständen, rechts daneben die Werte mit Datum auf einer Zeitachse.
 */
function curveOf(earlier: number[], dated: DatedValue[]): CurvePoint[] {
  const before = earlier.length
  const total = before + dated.length
  const even = (i: number) => (total === 1 ? 50 : (i / (total - 1)) * 100)

  // Eine Zeitachse gibt es erst ab zwei Trainings an verschiedenen Zeitpunkten.
  // Bis dahin stehen alle Werte in gleichen Abständen.
  const t0 = dated[0]?.t ?? 0
  const t1 = dated[dated.length - 1]?.t ?? 0
  const timed = t1 > t0
  // Platz links für die Werte von vor der App, höchstens 40 % der Breite
  const reserve = Math.min(40, before * 10)

  return [
    ...earlier.map((weight, i) => ({
      key: `earlier-${i}`,
      x: timed ? (i / before) * reserve : even(i),
      weight,
      t: null,
    })),
    ...dated.map((p, i) => ({
      key: p.key,
      x: timed ? reserve + ((p.t - t0) / (t1 - t0)) * (100 - reserve) : even(before + i),
      weight: p.weight,
      t: p.t,
    })),
  ]
}

/** Die Kurve einer Übung: erst die Werte von vor der App, dann die Trainings. */
const curveOfTrend = (trend: ExerciseTrend) =>
  curveOf(
    trend.earlier,
    trend.points.map((p) => ({ key: p.sessionId, t: p.t, weight: p.weight })),
  )

const curveOfBody = (entries: BodyWeight[]) =>
  curveOf(
    [],
    entries.map((e) => ({ key: e.id, t: e.measuredAt, weight: e.weight })),
  )

function Overview({
  stats,
  body,
  muscles,
  onSelect,
}: {
  stats: StatsData
  body: BodyWeight[]
  muscles: MuscleWork
  onSelect: (detail: StatsDetail) => void
}) {
  const workouts: WorkoutId[] = ['upper', 'lower']

  return (
    <main className="wn wn-page">
      <header className="wn-page-head">
        <h1 className="wn-title">Statistik</h1>
      </header>

      {stats.total === 0 ? (
        <section className="wn-empty">
          <h2 className="wn-label">Noch keine Trainings</h2>
          <p className="wn-detail">
            Trainings pro Woche und Trainingsdauer erscheinen nach deinem ersten Training.
          </p>
        </section>
      ) : (
        <>
          {muscles.last.size > 0 && <MuscleView work={muscles} />}
          <Weeks weeks={stats.weeks} average={stats.weeklyAverage} />
          <Durations items={stats.durations} />
        </>
      )}

      <Body entries={body} onOpen={() => onSelect({ kind: 'body' })} />

      {workouts.map((workout) => (
        <Trends
          key={workout}
          workout={workout}
          trends={stats.trends.filter((t) => t.workout === workout)}
          onSelect={(id) => onSelect({ kind: 'exercise', id })}
        />
      ))}
    </main>
  )
}

function Weeks({ weeks, average }: { weeks: WeekCount[]; average: number | null }) {
  const label = (week: WeekCount, i: number) => {
    const back = weeks.length - 1 - i
    const when =
      back === 0
        ? 'Diese Woche'
        : back === 1
          ? 'Letzte Woche'
          : `${formatDay(week.start)} – ${formatDay(week.end)}`
    return `${when} · ${countTrainings(week.count)}`
  }

  const max = Math.max(WEEK_GOAL, ...weeks.map((w) => w.count))
  // Beschriftung an jeder Zahl, bei sehr vielen Trainings nur an jeder zweiten
  const step = max <= 6 ? 1 : 2
  const ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step)

  return (
    <section className="wn-chartbox">
      <h2 className="wn-label">Trainings pro Woche</h2>
      <p className="wn-detail">
        {average === null
          ? `Ziel ${WEEK_GOAL} pro Woche`
          : `Im Schnitt ${formatDecimal(average)} pro Woche · Ziel ${WEEK_GOAL}`}
      </p>
      <BarChart
        name="Trainings pro Woche"
        bars={weeks.map((week, i) => ({
          key: String(week.start),
          value: week.count,
          label: label(week, i),
          reached: week.count >= WEEK_GOAL,
        }))}
        max={max}
        ticks={[
          ...ticks
            .filter((value) => value !== WEEK_GOAL)
            .map((value) => ({ value, label: String(value) })),
          { value: WEEK_GOAL, label: String(WEEK_GOAL), goal: true },
        ]}
        goalLabel="Ziel"
      />
    </section>
  )
}

function Durations({ items }: { items: DurationItem[] }) {
  const average = items.reduce((sum, item) => sum + item.ms, 0) / items.length
  const scale = barScale(
    items.map((item) => toMinutes(item.ms)),
    [10, 15, 20, 30, 60, 120],
  )

  return (
    <section className="wn-chartbox">
      <h2 className="wn-label">Trainingsdauer</h2>
      <p className="wn-detail">
        {items.length === 1
          ? `${toMinutes(average)} Min. beim letzten Training`
          : `Im Schnitt ${toMinutes(average)} Min. bei den letzten ${items.length} Trainings`}
      </p>
      {/* Ein einzelner Balken sagt nicht mehr als die Zahl darüber. */}
      {items.length > 1 && (
        <BarChart
          name="Trainingsdauer in Minuten"
          bars={items.map((item) => ({
            key: item.id,
            value: toMinutes(item.ms),
            label: `${formatShortDate(item.startedAt)} · ${WORKOUT_NAMES[item.workout]} · ${formatMinutes(item.ms)}`,
          }))}
          max={scale.max}
          ticks={[0, ...scale.ticks].map((value) => ({ value, label: String(value) }))}
        />
      )}
    </section>
  )
}

/** Körpergewicht in der Übersicht: Veränderung, kleine Verlaufslinie und letzter Wert. */
function Body({ entries, onOpen }: { entries: BodyWeight[]; onOpen: () => void }) {
  if (entries.length === 0) return null
  const first = entries[0]
  const last = entries[entries.length - 1]
  return (
    <section className="wn-chartbox wn-chartbox--row">
      <button
        type="button"
        className="wn-trow"
        onClick={onOpen}
        aria-label="Körpergewicht: Verlauf ansehen"
      >
        <span className="wn-copy">
          <span className="wn-label">Körpergewicht</span>
          <span className="wn-detail">
            {entries.length === 1
              ? `eingetragen ${formatLastTime(last.measuredAt, Date.now())}`
              : `${formatDelta(last.weight - first.weight)} seit ${formatDay(first.measuredAt)}`}
          </span>
        </span>
        <Sparkline points={curveOfBody(entries).map((p) => ({ x: p.x, value: p.weight }))} />
        <span className="wn-trow__value wn-trow__value--more">
          {formatKg(last.weight)} kg
          <ChevronRight size={22} strokeWidth={1.5} aria-hidden="true" />
        </span>
      </button>
    </section>
  )
}

interface TrendsProps {
  workout: WorkoutId
  trends: ExerciseTrend[]
  onSelect: (exerciseId: string) => void
}

/** Um wie viel Prozent die Gewichte im Schnitt gestiegen sind. null = noch zu wenig zum Vergleichen */
function gainOf(trends: ExerciseTrend[]): number | null {
  const gains = trends.flatMap((trend) => {
    const curve = curveOfTrend(trend)
    const first = curve[0].weight
    if (trend.unit !== 'kg' || curve.length < 2 || first <= 0) return []
    return [curve[curve.length - 1].weight / first - 1]
  })
  if (gains.length < 2) return null
  return Math.round((gains.reduce((sum, gain) => sum + gain, 0) / gains.length) * 100)
}

function Trends({ workout, trends, onSelect }: TrendsProps) {
  if (trends.length === 0) return null
  const gain = gainOf(trends)
  return (
    <section className="wn-group">
      <h2 className="wn-label">Übungen {WORKOUT_NAMES[workout]}</h2>
      {gain !== null && gain !== 0 && (
        <p className="wn-detail wn-gain">
          Im Schnitt {Math.abs(gain)} % {gain > 0 ? 'mehr' : 'weniger'} Gewicht als am Anfang
        </p>
      )}
      <ul className="wn-list">
        {trends.map((trend) => {
          const curve = curveOfTrend(trend)
          const first = curve[0]
          const last = curve[curve.length - 1]
          return (
            <li key={trend.id}>
              <button type="button" className="wn-trow" onClick={() => onSelect(trend.id)}>
                <span className="wn-copy">
                  <span className="wn-name">{trend.name}</span>
                  {trend.removed && <span className="wn-detail">nicht mehr dabei</span>}
                </span>
                <Sparkline points={curve.map((p) => ({ x: p.x, value: p.weight }))} />
                <span className="wn-trow__value">
                  {formatAmount(last.weight, trend.unit)}
                  <span className="wn-detail">
                    {curve.length === 1
                      ? first.t === null
                        ? 'vor der App'
                        : '1 Training'
                      : formatDelta(last.weight - first.weight, trend.unit)}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function ExerciseDetail({ exerciseId, onBack }: { exerciseId: string; onBack: () => void }) {
  // undefined = wird noch geladen, null = keine Werte (mehr) vorhanden
  const trend = useLiveQuery(() => loadTrend(exerciseId), [exerciseId])

  useEffect(() => {
    if (trend === null) onBack()
  }, [trend, onBack])

  if (!trend) return null

  const { points, earlier } = trend
  const curve = curveOfTrend(trend)
  const first = curve[0]
  const last = curve[curve.length - 1]
  const { unit } = trend
  const muscles = mainMuscles(exerciseId)
  const scale = lineScale(
    curve.map((p) => p.weight),
    unit !== 'kg' ? [1, 2, 5, 10, 20, 50] : [1, 2.5, 5, 10, 20, 25, 50, 100],
  )

  return (
    <main className="wn wn-page">
      <button type="button" className="wn-back" onClick={onBack}>
        <ChevronLeft size={24} strokeWidth={1.5} aria-hidden="true" />
        Statistik
      </button>

      <header className="wn-page-head">
        <p className="wn-detail">
          {WORKOUT_NAMES[trend.workout]}
          {muscles && ` · ${muscles}`}
          {trend.removed && ' · nicht mehr dabei'}
        </p>
        <h1 className="wn-title wn-title--detail">{trend.name}</h1>
        <p className="wn-detail">
          {points.length === 0
            ? 'Noch kein Training in der App'
            : points.length === 1
              ? '1 Training'
              : `${points.length} Trainings seit ${formatDay(points[0].t)}`}
        </p>
      </header>

      <section className="wn-chartbox">
        <div className="wn-stand">
          <div>
            <p className="wn-big">
              {formatKg(last.weight)}
              <small>{unitLabel(unit)}</small>
            </p>
            <p className="wn-detail">
              {curve.length === 1
                ? first.t === null
                  ? 'Stand vor der App. Nach dem ersten Training erscheint hier der Verlauf.'
                  : 'Nach dem zweiten Training erscheint hier der Verlauf.'
                : `${formatDelta(last.weight - first.weight, unit)} seit ${
                    first.t === null ? 'Beginn' : 'dem ersten Training'
                  }`}
            </p>
          </div>
          <ExerciseFigure id={exerciseId} size={140} animated />
        </div>
        {curve.length > 1 && (
          <LineChart
            name={`Verlauf ${trend.name}: von ${formatAmount(first.weight, unit)} auf ${formatAmount(last.weight, unit)}`}
            points={curve.map((p) => ({
              key: p.key,
              x: p.x,
              value: p.weight,
              label: `${p.t === null ? 'Vor der App' : formatShortDate(p.t)} · ${formatAmount(p.weight, unit)}`,
              hollow: p.t === null,
            }))}
            min={scale.min}
            max={scale.max}
            ticks={scale.ticks.map((value) => ({ value, label: formatKg(value) }))}
            hollowLabel="vor der App"
          />
        )}
      </section>

      <section className="wn-group">
        <h2 className="wn-label">Alle Werte</h2>
        <ul className="wn-values wn-values--plain">
          {[...points].reverse().map((p) => (
            <li key={p.sessionId}>
              <span>{formatShortDate(p.t)}</span>
              <span>{formatAmount(p.weight, unit)}</span>
            </li>
          ))}
          {earlier.length > 0 && (
            <li>
              <span>Vor der App</span>
              <span>
                {earlier.map(formatKg).join(' → ')} {unitLabel(unit)}
              </span>
            </li>
          )}
        </ul>
      </section>
    </main>
  )
}

/** Verlauf des Körpergewichts mit allen Einträgen. Ein Tipp auf einen Eintrag bietet das Löschen an. */
function BodyDetail({ onBack }: { onBack: () => void }) {
  const entries = useLiveQuery(loadBodyWeights, [])
  const [pickedId, setPickedId] = useState<string | null>(null)
  const empty = entries?.length === 0

  useEffect(() => {
    if (empty) onBack()
  }, [empty, onBack])

  if (!entries || entries.length === 0) return null

  const first = entries[0]
  const last = entries[entries.length - 1]
  const picked = entries.find((e) => e.id === pickedId)
  const curve = curveOfBody(entries)
  const scale = lineScale(
    entries.map((e) => e.weight),
    [0.5, 1, 2, 5, 10, 20, 50],
  )

  const remove = (id: string) => {
    setPickedId(null)
    void deleteBodyWeight(id)
  }

  return (
    <main className="wn wn-page">
      <button type="button" className="wn-back" onClick={onBack}>
        <ChevronLeft size={24} strokeWidth={1.5} aria-hidden="true" />
        Statistik
      </button>

      <header className="wn-page-head">
        <h1 className="wn-title wn-title--detail">Körpergewicht</h1>
        <p className="wn-detail">
          {entries.length === 1
            ? '1 Eintrag'
            : `${entries.length} Einträge seit ${formatDay(first.measuredAt)}`}
        </p>
      </header>

      <section className="wn-chartbox">
        <p className="wn-big">
          {formatKg(last.weight)}
          <small>kg</small>
        </p>
        <p className="wn-detail">
          {entries.length === 1
            ? 'Nach dem zweiten Eintrag erscheint hier der Verlauf.'
            : `${formatDelta(last.weight - first.weight)} seit dem ersten Eintrag`}
        </p>
        {entries.length > 1 && (
          <LineChart
            name={`Körpergewicht: von ${formatKg(first.weight)} kg auf ${formatKg(last.weight)} kg`}
            points={curve.map((p) => ({
              key: p.key,
              x: p.x,
              value: p.weight,
              label: `${formatShortDate(p.t ?? 0)} · ${formatKg(p.weight)} kg`,
            }))}
            min={scale.min}
            max={scale.max}
            ticks={scale.ticks.map((value) => ({ value, label: formatKg(value) }))}
          />
        )}
      </section>

      <section className="wn-group">
        <h2 className="wn-label">Alle Werte</h2>
        <ul className="wn-list">
          {[...entries].reverse().map((e) => (
            <li key={e.id}>
              <button type="button" className="wn-vrow" onClick={() => setPickedId(e.id)}>
                <span>{formatShortDate(e.measuredAt)}</span>
                <span>{formatKg(e.weight)} kg</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="wn-detail wn-hint">Tippe auf einen Eintrag, um ihn zu löschen.</p>
      </section>

      {picked && (
        <Dialog sheet title="Eintrag löschen?" onClose={() => setPickedId(null)}>
          <p>
            {formatShortDate(picked.measuredAt)} · {formatKg(picked.weight)} kg. Das lässt sich nicht
            rückgängig machen.
          </p>
          <div className="wn-dialog__actions">
            <button type="button" className="wn-primary" onClick={() => remove(picked.id)}>
              Endgültig löschen
            </button>
            <button type="button" className="wn-secondary" onClick={() => setPickedId(null)}>
              Behalten
            </button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
