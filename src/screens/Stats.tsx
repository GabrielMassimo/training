import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { WORKOUT_NAMES, type WorkoutId } from '../db'
import {
  loadStats,
  loadTrend,
  WEEK_GOAL,
  type DurationItem,
  type ExerciseTrend,
  type WeekCount,
} from '../queries'
import { BarChart, LineChart, Sparkline, barScale, lineScale } from '../charts'
import {
  formatDay,
  formatDecimal,
  formatDelta,
  formatKg,
  formatMinutes,
  formatShortDate,
  toMinutes,
} from '../format'

interface Props {
  /** null = Übersicht, sonst der Gewichtsverlauf dieser Übung */
  exerciseId: string | null
  onSelect: (exerciseId: string | null) => void
}

export function Stats({ exerciseId, onSelect }: Props) {
  return exerciseId ? (
    <ExerciseDetail exerciseId={exerciseId} onBack={() => onSelect(null)} />
  ) : (
    <Overview onSelect={onSelect} />
  )
}

const countTrainings = (n: number) =>
  n === 0 ? 'kein Training' : n === 1 ? '1 Training' : `${n} Trainings`

function Overview({ onSelect }: { onSelect: (exerciseId: string) => void }) {
  const stats = useLiveQuery(loadStats, [])
  if (!stats) return null

  const workouts: WorkoutId[] = ['upper', 'lower']

  return (
    <main className="screen screen--tabs">
      <header className="home-head">
        <p className="sub num">{stats.total === 1 ? '1 Training' : `${stats.total} Trainings`}</p>
        <h1>Statistik</h1>
      </header>

      {stats.total === 0 ? (
        <section className="empty">
          <h2>Noch keine Zahlen</h2>
          <p className="sub">Nach deinem ersten Training siehst du hier, wie es läuft.</p>
        </section>
      ) : (
        <>
          <Weeks weeks={stats.weeks} average={stats.weeklyAverage} />
          <Durations items={stats.durations} />
          {workouts.map((workout) => (
            <Trends
              key={workout}
              workout={workout}
              trends={stats.trends.filter((t) => t.workout === workout)}
              onSelect={onSelect}
            />
          ))}
        </>
      )}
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

interface TrendsProps {
  workout: WorkoutId
  trends: ExerciseTrend[]
  onSelect: (exerciseId: string) => void
}

function Trends({ workout, trends, onSelect }: TrendsProps) {
  if (trends.length === 0) return null
  return (
    <section>
      <h2 className="section-title">Gewichtsverlauf {WORKOUT_NAMES[workout]}</h2>
      <ul>
        {trends.map((trend) => {
          const first = trend.points[0]
          const last = trend.points[trend.points.length - 1]
          return (
            <li key={trend.id}>
              <button className="hrow" onClick={() => onSelect(trend.id)}>
                <span className="hrow__main">
                  <span className="hrow__title">{trend.name}</span>
                  <span className="sub num">
                    {trend.points.length === 1 ? (
                      '1 Training'
                    ) : (
                      <>
                        <Delta kg={last.weight - first.weight} /> seit {formatDay(first.t)}
                      </>
                    )}
                  </span>
                </span>
                <span className="hrow__side num">
                  <Sparkline points={trend.points.map((p) => ({ t: p.t, value: p.weight }))} />
                  <span className="hrow__value">{formatKg(last.weight)} kg</span>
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
function Delta({ kg }: { kg: number }) {
  return <span className={kg > 0 ? 'delta is-up' : 'delta'}>{formatDelta(kg)}</span>
}

function ExerciseDetail({ exerciseId, onBack }: { exerciseId: string; onBack: () => void }) {
  // undefined = wird noch geladen, null = keine Werte (mehr) vorhanden
  const trend = useLiveQuery(() => loadTrend(exerciseId), [exerciseId])

  useEffect(() => {
    if (trend === null) onBack()
  }, [trend, onBack])

  if (!trend) return null

  const { points } = trend
  const first = points[0]
  const last = points[points.length - 1]
  const scale = lineScale(
    points.map((p) => p.weight),
    [1, 2.5, 5, 10, 20, 25, 50, 100],
  )

  return (
    <main className="screen screen--tabs">
      <button className="back" onClick={onBack}>
        <ChevronLeft size={20} strokeWidth={1.5} aria-hidden="true" />
        Statistik
      </button>

      <header className="home-head">
        <p className="accent-label">{WORKOUT_NAMES[trend.workout]}</p>
        <h1>{trend.name}</h1>
        <p className="sub num">
          {points.length === 1
            ? '1 Training'
            : `${points.length} Trainings seit ${formatDay(first.t)}`}
        </p>
      </header>

      <section className="stat">
        <div className="figure">
          <p className="figure__value">
            {formatKg(last.weight)}
            <span className="figure__unit">kg</span>
          </p>
          <p className="sub num">
            {points.length === 1 ? (
              'Nach dem zweiten Training erscheint hier der Verlauf.'
            ) : (
              <>
                <Delta kg={last.weight - first.weight} /> seit dem ersten Training
              </>
            )}
          </p>
        </div>
        {points.length > 1 && (
          <LineChart
            name={`Gewichtsverlauf ${trend.name}: von ${formatKg(first.weight)} kg auf ${formatKg(last.weight)} kg`}
            points={points.map((p) => ({
              key: p.sessionId,
              t: p.t,
              value: p.weight,
              label: `${formatShortDate(p.t)} · ${formatKg(p.weight)} kg`,
            }))}
            min={scale.min}
            max={scale.max}
            ticks={scale.ticks.map((value) => ({ value, label: formatKg(value) }))}
          />
        )}
      </section>

      <section>
        <h2 className="section-title">Alle Werte</h2>
        <ul className="summary__list summary__list--flush">
          {[...points].reverse().map((p) => (
            <li key={p.sessionId}>
              <span>{formatShortDate(p.t)}</span>
              <span className="num">{formatKg(p.weight)} kg</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
