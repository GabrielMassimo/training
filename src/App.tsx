import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Session } from './db'
import { finishWorkout } from './actions'
import { TabBar } from './TabBar'
import { Home } from './screens/Home'
import { History } from './screens/History'
import { Workout } from './screens/Workout'
import { Summary } from './screens/Summary'

/** Welcher Bereich gerade offen ist. Im Verlauf kann ein einzelnes Training geöffnet sein. */
type View = { tab: 'home' } | { tab: 'history'; sessionId: string | null }

export function App() {
  // undefined = wird noch geladen, null = kein Workout läuft
  const running = useLiveQuery(
    () =>
      db.sessions
        .filter((s) => s.endedAt === null)
        .first()
        .then((s) => s ?? null),
    [],
  )
  const [summaryId, setSummaryId] = useState<string | null>(null)
  const [view, setView] = useState<View>({ tab: 'home' })

  // Jeder Bildschirmwechsel beginnt oben.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [view])

  const finish = async (session: Session) => {
    setSummaryId(session.id)
    try {
      await finishWorkout(session)
    } catch (error) {
      console.error(error)
      setSummaryId(null)
    }
  }

  const openSession = (sessionId: string | null) => setView({ tab: 'history', sessionId })

  if (summaryId) return <Summary sessionId={summaryId} onClose={() => setSummaryId(null)} />
  if (running === undefined) return null
  if (running) return <Workout session={running} onFinish={finish} />

  return (
    <>
      {view.tab === 'home' ? (
        <Home onOpenSession={openSession} />
      ) : (
        <History sessionId={view.sessionId} onSelect={openSession} />
      )}
      <TabBar
        tab={view.tab}
        onChange={(tab) => setView(tab === 'home' ? { tab } : { tab, sessionId: null })}
      />
    </>
  )
}
