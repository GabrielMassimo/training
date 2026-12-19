import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Session } from './db'
import { finishWorkout } from './actions'
import { TabBar, type Tab } from './TabBar'
import { Home } from './screens/Home'
import { History } from './screens/History'
import { Stats, type StatsDetail } from './screens/Stats'
import { Exercises, type ExercisesDetail } from './screens/Exercises'
import { Workout } from './screens/Workout'
import { Summary } from './screens/Summary'

/**
 * Welcher Bereich gerade offen ist. Im Verlauf kann ein einzelnes Training geöffnet sein,
 * in der Statistik der Verlauf einer Übung oder das Körpergewicht, bei den Übungen
 * das Bearbeiten oder Hinzufügen.
 */
type View =
  | { tab: 'home' }
  | { tab: 'history'; sessionId: string | null }
  | { tab: 'stats'; detail: StatsDetail }
  | { tab: 'exercises'; detail: ExercisesDetail }

/** Der Bereich, wie er nach einem Tipp auf die Leiste aussieht: immer auf der obersten Ebene. */
function topOf(tab: Tab): View {
  if (tab === 'history') return { tab, sessionId: null }
  if (tab === 'stats') return { tab, detail: null }
  if (tab === 'exercises') return { tab, detail: null }
  return { tab }
}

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
  const openStats = (detail: StatsDetail) => setView({ tab: 'stats', detail })
  const openExercises = (detail: ExercisesDetail) => setView({ tab: 'exercises', detail })

  if (summaryId) return <Summary sessionId={summaryId} onClose={() => setSummaryId(null)} />
  if (running === undefined) return null
  if (running) return <Workout session={running} onFinish={finish} />

  return (
    <>
      {view.tab === 'home' && <Home onOpenSession={openSession} />}
      {view.tab === 'history' && <History sessionId={view.sessionId} onSelect={openSession} />}
      {view.tab === 'stats' && <Stats detail={view.detail} onSelect={openStats} />}
      {view.tab === 'exercises' && <Exercises detail={view.detail} onSelect={openExercises} />}
      <TabBar tab={view.tab} onChange={(tab) => setView(topOf(tab))} />
    </>
  )
}
