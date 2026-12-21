import type { ReactNode } from 'react'

export type Tab = 'home' | 'history' | 'stats' | 'exercises'

/**
 * Die Zeichen der Leiste im Design „Walnut". Beim gewählten Bereich ist das Zeichen gefüllt,
 * die Linie im Kalender (`tabbar__cut`) bekommt dann die Farbe des Hintergrunds.
 */
const items: { id: Tab; label: string; icon: ReactNode }[] = [
  {
    id: 'home',
    label: 'Start',
    icon: (
      <path d="M2.8 10.4 12 2.8l9.2 7.6v10.1a.6.6 0 0 1-.6.7h-5.8v-7H9.2v7H3.4a.6.6 0 0 1-.6-.7Z" />
    ),
  },
  {
    id: 'history',
    label: 'Verlauf',
    icon: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2.6" />
        <path className="tabbar__cut" d="M3 10h18" />
        <path d="M7 2v5m10-5v5" />
      </>
    ),
  },
  {
    id: 'stats',
    label: 'Statistik',
    icon: <path strokeWidth="2.2" d="M5 20v-6m7 6V3m7 17V9" />,
  },
  {
    id: 'exercises',
    label: 'Übungen',
    icon: (
      <>
        <rect x="4" y="5" width="4" height="14" rx="1" />
        <rect x="16" y="5" width="4" height="14" rx="1" />
        <path d="M8 12h8M1.5 9v6m21-6v6" />
      </>
    ),
  },
]

/** Leiste am unteren Rand zum Wechseln zwischen den Bereichen der App. */
export function TabBar({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  return (
    <nav className="tabbar" aria-label="Bereiche">
      {items.map(({ id, label, icon }) => (
        <button
          key={id}
          type="button"
          className="tabbar__item"
          aria-current={tab === id ? 'page' : undefined}
          onClick={() => onChange(id)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {icon}
          </svg>
          {label}
        </button>
      ))}
    </nav>
  )
}
