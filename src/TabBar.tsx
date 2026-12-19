import { CalendarDays, ChartNoAxesColumn, Dumbbell, House } from 'lucide-react'

export type Tab = 'home' | 'history' | 'stats' | 'exercises'

const items = [
  { id: 'home', label: 'Start', Icon: House },
  { id: 'history', label: 'Verlauf', Icon: CalendarDays },
  { id: 'stats', label: 'Statistik', Icon: ChartNoAxesColumn },
  { id: 'exercises', label: 'Übungen', Icon: Dumbbell },
] as const

/** Leiste am unteren Rand zum Wechseln zwischen den Bereichen der App. */
export function TabBar({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  return (
    <nav className="tabbar" aria-label="Bereiche">
      {items.map(({ id, label, Icon }) => (
        <button
          key={id}
          className={tab === id ? 'tabbar__item is-active' : 'tabbar__item'}
          aria-current={tab === id ? 'page' : undefined}
          onClick={() => onChange(id)}
        >
          <Icon size={22} strokeWidth={1.5} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}
