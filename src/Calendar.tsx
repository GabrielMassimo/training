import { ChevronLeft, ChevronRight } from 'lucide-react'
import { WORKOUT_NAMES, type Session } from './db'
import {
  addDays,
  addMonths,
  formatFullDate,
  formatMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from './format'

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

interface Props {
  /** Erster Tag des gezeigten Monats */
  month: number
  /** Beendete Trainings, in beliebiger Reihenfolge */
  sessions: Session[]
  /** Wann eine Dehnrunde zu Ende war, in beliebiger Reihenfolge */
  stretches: number[]
  onMonth: (month: number) => void
  onOpen: (sessionId: string) => void
}

/**
 * Monatsansicht mit einem Punkt an jedem Trainingstag: gefüllt für Oberkörper,
 * als Ring für Unterkörper. Ein kurzer Strich heißt: gedehnt. Ein Tipp auf den Tag öffnet das Training.
 */
export function Calendar({ month, sessions, stretches, onMonth, onOpen }: Props) {
  const now = Date.now()
  const today = startOfDay(now)
  const next = addMonths(month, 1)

  // Trainings je Tag, das früheste zuerst
  const byDay = new Map<number, Session[]>()
  for (const session of [...sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    const day = startOfDay(session.startedAt)
    byDay.set(day, [...(byDay.get(day) ?? []), session])
  }

  const stretched = new Set(stretches.map(startOfDay))

  // Ganze Wochen von Montag bis Sonntag, die den Monat abdecken. null = Tag eines anderen Monats.
  const days: (number | null)[] = []
  for (let day = startOfWeek(month); day < next || days.length % 7 !== 0; day = addDays(day, 1)) {
    days.push(day >= month && day < next ? day : null)
  }

  const count = sessions.filter((s) => s.startedAt >= month && s.startedAt < next).length
  const first = sessions.reduce((min, s) => Math.min(min, s.startedAt), now)

  return (
    <section className="wn-cal" aria-label="Kalender">
      <div className="wn-cal__head">
        <div>
          <h2 className="wn-label">{formatMonth(month)}</h2>
          <p className="wn-detail">
            {count === 0 ? 'Kein Training' : count === 1 ? '1 Training' : `${count} Trainings`}
          </p>
        </div>
        <div className="wn-cal__nav">
          <button
            type="button"
            className="wn-icon"
            onClick={() => onMonth(addMonths(month, -1))}
            disabled={month <= startOfMonth(first)}
            aria-label="Monat davor"
          >
            <ChevronLeft size={24} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="wn-icon"
            onClick={() => onMonth(next)}
            disabled={month >= startOfMonth(now)}
            aria-label="Monat danach"
          >
            <ChevronRight size={24} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="wn-cal__week" aria-hidden="true">
        {WEEKDAYS.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>

      <div className="wn-cal__days" key={month}>
        {days.map((day, i) => {
          if (day === null) return <span key={i} />
          const list = byDay.get(day) ?? []
          const className = day === today ? 'wn-cal__day is-today' : 'wn-cal__day'
          const inner = (
            <>
              <span className="wn-cal__num">{new Date(day).getDate()}</span>
              <span className="wn-cal__dots" aria-hidden="true">
                {list.slice(0, 3).map((s) => (
                  <span key={s.id} className={s.workout === 'lower' ? 'wn-dot is-ring' : 'wn-dot'} />
                ))}
                {stretched.has(day) && <span className="wn-dot is-dash" />}
              </span>
            </>
          )
          if (list.length === 0) {
            return (
              <span key={i} className={className}>
                {inner}
              </span>
            )
          }
          return (
            <button
              key={i}
              type="button"
              className={className}
              // Gab es an einem Tag zwei Trainings, öffnet sich das spätere.
              onClick={() => onOpen(list[list.length - 1].id)}
              aria-label={`${formatFullDate(day)} · ${list.map((s) => WORKOUT_NAMES[s.workout]).join(' und ')}${stretched.has(day) ? ', gedehnt' : ''}`}
            >
              {inner}
            </button>
          )
        })}
      </div>

      <p className="wn-cal__legend">
        <span>
          <span className="wn-dot" aria-hidden="true" />
          {WORKOUT_NAMES.upper}
        </span>
        <span>
          <span className="wn-dot is-ring" aria-hidden="true" />
          {WORKOUT_NAMES.lower}
        </span>
        {stretches.length > 0 && (
          <span>
            <span className="wn-dot is-dash" aria-hidden="true" />
            Gedehnt
          </span>
        )}
      </p>
    </section>
  )
}
