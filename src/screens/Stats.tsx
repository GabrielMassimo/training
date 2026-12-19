import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { WORKOUT_NAMES, type BodyWeight, type Unit, type WorkoutId } from '../db'
import { deleteBodyWeight } from '../actions'
import {
  loadBodyWeights,
  loadStats,
  loadTrend,
  WEEK_GOAL,
  type DurationItem,
  type ExerciseTrend,
  type WeekCount,
} from '../queries'
import { BarChart, LineChart, Sparkline, barScale, lineScale } from '../charts'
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
  const back = () => onSelect(null)
  if (detail?.kind === 'exercise') return <ExerciseDetail exerciseId={detail.id} onBack={back} />
  if (detail?.kind === 'body') return <BodyDetail onBack={back} />
  return <Overview onSelect={onSelect} />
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

function Overview({ onSelect }: { onSelect: (detail: StatsDetail) => void }) {
  const stats = useLiveQuery(loadStats, [])
  const body = useLiveQuery(loadBodyWeights, [])
  if (!stats || !body) return null

  const workouts: WorkoutId[] = ['upper', 'lower']

  return (
    <main className="screen screen--tabs">
      <header className="home-head">
        <p className="sub num">{stats.total === 1 ? '1 Training' : `${stats.total} Trainings`}</p>
        <h1>Statistik</h1>
      </header>

      {stats.total === 0 ? (
        <section className="empty">
          <h2>Noch keine Trainings</h2>
          <p className="sub">
            Trainings pro Woche und Trainingsdauer erscheinen nach deinem ersten Training.
          </p>
        </section>
      ) : (
        <>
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
  const current = weeks[weeks.length - 1]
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

  return (
    <section className="stat">
      <h2 className="section-title">Trainings pro Woche</h2>
      <div className="figure">
        <p className="figure__value">{formatDecimal(average ?? current.count)}</p>
        <p className="sub">
          {average === null ? 'diese Woche' : 'pro Woche im Schnitt'} · Ziel {WEEK_GOAL}
        </p>
      </div>
      <BarChart
        name="Trainings pro Woche"
        bars={weeks.map((week, i) => ({
          key: String(week.start),
          value: week.count,
          label: label(week, i),
        }))}
        max={Math.max(WEEK_GOAL, ...weeks.map((w) => w.count))}
        ticks={[{ value: WEEK_GOAL, label: 'Ziel', goal: true }]}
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
    <section className="stat">
      <h2 className="section-title">Trainingsdauer</h2>
      <div className="figure">
        <p className="figure__value">
          {toMinutes(average)}
          <span className="figure__unit">Min.</span>
        </p>
        <p className="sub">
          {items.length === 1
            ? 'beim letzten Training'
            : `im Schnitt der letzten ${items.length} Trainings`}
        </p>
      </div>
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
          ticks={scale.ticks.map((value) => ({ value, label: String(value) }))}
        />
      )}
    </section>
  )
}

/** Körpergewicht in der Übersicht: letzter Wert, Veränderung und kleine Verlaufslinie. */
function Body({ entries, onOpen }: { entries: BodyWeight[]; onOpen: () => void }) {
  if (entries.length === 0) return null
  const first = entries[0]
  const last = entries[entries.length - 1]
  return (
    <section>
      <h2 className="section-title">Körpergewicht</h2>
      <button className="hrow" onClick={onOpen} aria-label="Körpergewicht: Verlauf ansehen">
        <span className="hrow__main">
          <span className="hrow__title">{formatKg(last.weight)} kg</span>
          <span className="sub num">
            {entries.length === 1
              ? `eingetragen ${formatLastTime(last.measuredAt, Date.now())}`
              : `${formatDelta(last.weight - first.weight)} seit ${formatDay(first.measuredAt)}`}
          </span>
        </span>
        <span className="hrow__side">
          <Sparkline points={curveOfBody(entries).map((p) => ({ x: p.x, value: p.weight }))} />
          <ChevronRight size={18} strokeWidth={1.5} aria-hidden="true" />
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

function Trends({ workout, trends, onSelect }: TrendsProps) {
  if (trends.length === 0) return null
  return (
    <section>
      <h2 className="section-title">Übungen {WORKOUT_NAMES[workout]}</h2>
      <ul>
        {trends.map((trend) => {
          const curve = curveOfTrend(trend)
          const first = curve[0]
          const last = curve[curve.length - 1]
          return (
            <li key={trend.id}>
              <button className="hrow" onClick={() => onSelect(trend.id)}>
                <span className="hrow__main">
                  <span className="hrow__title">{trend.name}</span>
                  <span className="sub num">
                    {trend.removed && 'nicht mehr dabei · '}
                    {curve.length === 1 ? (
                      first.t === null ? (
                        'vor der App'
                      ) : (
                        '1 Training'
                      )
                    ) : (
                      <>
                        <Delta change={last.weight - first.weight} unit={trend.unit} /> seit{' '}
                        {first.t === null ? 'Beginn' : formatDay(first.t)}
                      </>
                    )}
                  </span>
                </span>
                <span className="hrow__side num">
                  <Sparkline points={curve.map((p) => ({ x: p.x, value: p.weight }))} />
                  <span className="hrow__value">{formatAmount(last.weight, trend.unit)}</span>
                  <ChevronRight size={18} strokeWidth={1.5} aria-hidden="true" />
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Veränderung mit Vorzeichen. Eine Steigerung ist grün. */
function Delta({ change, unit }: { change: number; unit: Unit }) {
  return (
    <span className={change > 0 ? 'delta is-up' : 'delta'}>{formatDelta(change, unit)}</span>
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
  const scale = lineScale(
    curve.map((p) => p.weight),
    unit === 'reps' ? [1, 2, 5, 10, 20, 50] : [1, 2.5, 5, 10, 20, 25, 50, 100],
  )

  return (
    <main className="screen screen--tabs">
      <button className="back" onClick={onBack}>
        <ChevronLeft size={20} strokeWidth={1.5} aria-hidden="true" />
        Statistik
      </button>

      <header className="home-head">
        <p className="accent-label">
          {WORKOUT_NAMES[trend.workout]}
          {trend.removed && ' · nicht mehr dabei'}
        </p>
        <h1>{trend.name}</h1>
        <p className="sub num">
          {points.length === 0
            ? 'Noch kein Training in der App'
            : points.length === 1
              ? '1 Training'
              : `${points.length} Trainings seit ${formatDay(points[0].t)}`}
        </p>
      </header>

      <section className="stat">
        <div className="figure">
          <p className="figure__value">
            {formatKg(last.weight)}
            <span className="figure__unit">{unitLabel(unit)}</span>
          </p>
          <p className="sub num">
            {curve.length === 1 ? (
              first.t === null ? (
                'Stand vor der App. Nach dem ersten Training erscheint hier der Verlauf.'
              ) : (
                'Nach dem zweiten Training erscheint hier der Verlauf.'
              )
            ) : (
              <>
                <Delta change={last.weight - first.weight} unit={trend.unit} /> seit{' '}
                {first.t === null ? 'Beginn' : 'dem ersten Training'}
              </>
            )}
          </p>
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

      <section>
        <h2 className="section-title">Alle Werte</h2>
        <ul className="summary__list summary__list--flush">
          {[...points].reverse().map((p) => (
            <li key={p.sessionId}>
              <span>{formatShortDate(p.t)}</span>
              <span className="num">{formatAmount(p.weight, unit)}</span>
            </li>
          ))}
          {earlier.length > 0 && (
            <li>
              <span>Vor der App</span>
              <span className="num">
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
  const panel = useRef<HTMLDivElement>(null)
  const empty = entries?.length === 0

  useEffect(() => {
    if (empty) onBack()
  }, [empty, onBack])

  useEffect(() => {
    if (pickedId) panel.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [pickedId])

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
    <main className="screen screen--tabs">
      <button className="back" onClick={onBack}>
        <ChevronLeft size={20} strokeWidth={1.5} aria-hidden="true" />
        Statistik
      </button>

      <header className="home-head">
        <h1>Körpergewicht</h1>
        <p className="sub num">
          {entries.length === 1
            ? '1 Eintrag'
            : `${entries.length} Einträge seit ${formatDay(first.measuredAt)}`}
        </p>
      </header>

      <section className="stat">
        <div className="figure">
          <p className="figure__value">
            {formatKg(last.weight)}
            <span className="figure__unit">kg</span>
          </p>
          <p className="sub num">
            {entries.length === 1
              ? 'Nach dem zweiten Eintrag erscheint hier der Verlauf.'
              : `${formatDelta(last.weight - first.weight)} seit dem ersten Eintrag`}
          </p>
        </div>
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

      <section>
        <h2 className="section-title">Alle Werte</h2>
        <ul>
          {[...entries].reverse().map((e) => (
            <li key={e.id}>
              <button
                className={e.id === pickedId ? 'vrow is-picked' : 'vrow'}
                onClick={() => setPickedId(e.id === pickedId ? null : e.id)}
              >
                <span>{formatShortDate(e.measuredAt)}</span>
                <span className="num">{formatKg(e.weight)} kg</span>
              </button>
            </li>
          ))}
        </ul>
        {!picked && <p className="sub hint">Tippe auf einen Eintrag, um ihn zu löschen.</p>}
      </section>

      {picked && (
        <div className="panel" ref={panel} role="group" aria-label="Eintrag löschen">
          <p className="panel__title">Eintrag löschen?</p>
          <p className="sub num">
            {formatShortDate(picked.measuredAt)} · {formatKg(picked.weight)} kg. Das lässt sich
            nicht rückgängig machen.
          </p>
          <button className="btn btn--primary" onClick={() => remove(picked.id)}>
            Endgültig löschen
          </button>
          <button className="btn btn--outline" onClick={() => setPickedId(null)}>
            Behalten
          </button>
        </div>
      )}
    </main>
  )
}
