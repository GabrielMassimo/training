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
  onMonth: (month: number) => void
  onOpen: (sessionId: string) => void
}

/**
 * Monatsansicht mit einem Punkt an jedem Trainingstag: gefüllt für Oberkörper,
 * als Ring für Unterkörper. Ein Tipp auf den Tag öffnet das Training.
 */
export function Calendar({ month, sessions, onMonth, onOpen }: Props) {
  const now = Date.now()
  const today = startOfDay(now)
  const next = addMonths(month, 1)

  // Trainings je Tag, das früheste zuerst
  const byDay = new Map<number, Session[]>()
  for (const session of [...sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    const day = startOfDay(session.startedAt)
    byDay.set(day, [...(byDay.get(day) ?? []), session])
  }

  // Ganze Wochen von Montag bis Sonntag, die den Monat abdecken. null = Tag eines anderen Monats.
  const days: (number | null)[] = []
  for (let day = startOfWeek(month); day < next || days.length % 7 !== 0; day = addDays(day, 1)) {
    days.push(day >= month && day < next ? day : null)
  }

  const count = sessions.filter((s) => s.startedAt >= month && s.startedAt < next).length
  const first = sessions.reduce((min, s) => Math.min(min, s.startedAt), now)

  return (
    <section className="cal" aria-label="Kalender">
      <div className="cal__head">
        <div>
          <h2 className="cal__title">{formatMonth(month)}</h2>
          <p className="sub num">
            {count === 0 ? 'Kein Training' : count === 1 ? '1 Training' : `${count} Trainings`}
          </p>
        </div>
        <div className="cal__nav">
          <button
            className="cal__arrow"
            onClick={() => onMonth(addMonths(month, -1))}
            disabled={month <= startOfMonth(first)}
            aria-label="Monat davor"
          >
            <ChevronLeft size={20} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <button
            className="cal__arrow"
            onClick={() => onMonth(next)}
            disabled={month >= startOfMonth(now)}
            aria-label="Monat danach"
          >
            <ChevronRight size={20} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="cal__week" aria-hidden="true">
        {WEEKDAYS.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>

      <div className="cal__days" key={month}>
        {days.map((day, i) => {
          if (day === null) return <span key={i} />
          const list = byDay.get(day) ?? []
          const className = `cal__day${list.length > 0 ? ' is-on' : ''}${day === today ? ' is-today' : ''}`
          const inner = (
            <>
              <span className="cal__num num">{new Date(day).getDate()}</span>
              <span className="cal__dots" aria-hidden="true">
                {list.slice(0, 3).map((s) => (
                  <span key={s.id} className={s.workout === 'lower' ? 'cal__dot is-ring' : 'cal__dot'} />
                ))}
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
              className={className}
              // Gab es an einem Tag zwei Trainings, öffnet sich das spätere.
              onClick={() => onOpen(list[list.length - 1].id)}
              aria-label={`${formatFullDate(day)} · ${list.map((s) => WORKOUT_NAMES[s.workout]).join(' und ')}`}
            >
              {inner}
            </button>
          )
        })}
      </div>

      <p className="cal__legend">
        <span className="cal__key">
          <span className="cal__dot" aria-hidden="true" />
          {WORKOUT_NAMES.upper}
        </span>
        <span className="cal__key">
          <span className="cal__dot is-ring" aria-hidden="true" />
          {WORKOUT_NAMES.lower}
        </span>
      </p>
    </section>
  )
}
