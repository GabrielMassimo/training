import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Session } from './db'
import { finishWorkout } from './actions'
import { Home } from './screens/Home'
import { Workout } from './screens/Workout'
import { Summary } from './screens/Summary'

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

  const finish = async (session: Session) => {
    setSummaryId(session.id)
    try {
      await finishWorkout(session)
    } catch (error) {
      console.error(error)
      setSummaryId(null)
    }
  }

  if (summaryId) return <Summary sessionId={summaryId} onClose={() => setSummaryId(null)} />
  if (running === undefined) return null
  if (running) return <Workout session={running} onFinish={finish} />
  return <Home />
}
