import { useEffect, useLayoutEffect, useRef, useState, type AnimationEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Session, type WorkoutId } from './db'
import { discardWorkout, finishWorkout, startWorkout } from './actions'
import { reducedMotion, wait } from './motion'
import { releaseTone, soundOverMute, unlockTone } from './tone'
import { breathSoundOn } from './useBreathSound'
import { TabBar, type Tab } from './TabBar'
import { Home, type HomePage } from './screens/Home'
import { History } from './screens/History'
import { Stats, type StatsDetail } from './screens/Stats'
import { Exercises, type ExercisesDetail } from './screens/Exercises'
import { Workout } from './screens/Workout'
import { Summary } from './screens/Summary'
import { Stretching } from './screens/Stretching'
import { BreathRound } from './screens/Breathing'
import type { Breath } from './breathing'
import type { StretchPlan } from './stretching'

/**
 * Welcher Bereich gerade offen ist. Vom Start aus kann die Auswahl der Dehnrunden oder der
 * Atemübungen geöffnet sein, im Verlauf kann ein einzelnes Training geöffnet sein,
 * in der Statistik der Verlauf einer Übung oder das Körpergewicht, bei den Übungen
 * das Bearbeiten oder Hinzufügen.
 */
type View =
  | { tab: 'home'; page: HomePage }
  | { tab: 'history'; sessionId: string | null }
  | { tab: 'stats'; detail: StatsDetail }
  | { tab: 'exercises'; detail: ExercisesDetail }

/** Der Bereich, wie er nach einem Tipp auf die Leiste aussieht: immer auf der obersten Ebene. */
function topOf(tab: Tab): View {
  if (tab === 'history') return { tab, sessionId: null }
  if (tab === 'stats') return { tab, detail: null }
  if (tab === 'exercises') return { tab, detail: null }
  return { tab, page: null }
}

/** true = in dem Bereich ist eine Einzelansicht offen, nicht seine Übersicht */
function hasDetail(view: View): boolean {
  if (view.tab === 'history') return view.sessionId !== null
  if (view.tab === 'stats' || view.tab === 'exercises') return view.detail !== null
  return view.page !== null
}

/** Wie tief man in einem Bereich ist: 0 = Übersicht. Die eigene Übung liegt noch hinter dem Hinzufügen. */
const depthOf = (view: View) =>
  !hasDetail(view) ? 0 : view.tab === 'exercises' && view.detail?.kind === 'new' ? 2 : 1

/**
 * Wie der Workout-Bildschirm gerade steht:
 * in = schiebt sich von unten über den Startbildschirm, open = ist danach offen,
 * out = fährt nach unten weg (Workout verwerfen).
 * null = ohne Bewegung da, zum Beispiel wenn die App mit laufendem Workout startet.
 */
type Sheet = null | 'in' | 'open' | 'out'

/** So lange fährt das Blatt beim Verwerfen nach unten (siehe `.sheet--out` in src/walnut.css). */
const SHEET_OUT_MS = 300
/** So lange blendet das Workout aus, bevor die Zusammenfassung kommt. */
const LEAVE_MS = 180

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
  // Die offene Dehnrunde. Sie liegt wie die Zusammenfassung allein auf dem Bildschirm. null = keine
  const [stretching, setStretching] = useState<StretchPlan | null>(null)
  // Die laufende Atemübung, ebenfalls allein auf dem Bildschirm. null = keine
  const [breath, setBreath] = useState<Breath | null>(null)
  const [view, setView] = useState<View>({ tab: 'home', page: null })
  const [sheet, setSheet] = useState<Sheet>(null)
  // Wie weit der Startbildschirm gescrollt war, als das Workout begann
  const [underTop, setUnderTop] = useState(0)
  const [leaving, setLeaving] = useState(false)
  const busy = useRef(false)
  // Wo die Übersicht eines Bereichs stand, als daraus eine Einzelansicht geöffnet wurde
  const listTop = useRef<{ tab: Tab; y: number } | null>(null)
  // Wie die Seite hereinkommt: in eine Einzelansicht hinein, zurück zur Übersicht oder ein anderer Bereich
  const [move, setMove] = useState<'tab' | 'in' | 'back'>('tab')
  // Dorthin springt die Seite beim nächsten Wechsel. null = nach oben
  const restoreTo = useRef<number | null>(null)

  const go = (next: View) => {
    restoreTo.current = null
    if (next.tab !== view.tab) {
      listTop.current = null
    } else if (!hasDetail(view) && hasDetail(next)) {
      listTop.current = { tab: view.tab, y: window.scrollY }
    } else if (hasDetail(view) && !hasDetail(next) && listTop.current?.tab === next.tab) {
      restoreTo.current = listTop.current.y
    }
    const deeper = depthOf(next) - depthOf(view)
    setMove(next.tab !== view.tab ? 'tab' : deeper > 0 ? 'in' : deeper < 0 ? 'back' : depthOf(next) > 0 ? move : 'tab')
    setView(next)
  }

  // Jeder Bildschirmwechsel beginnt oben. Nur wer aus einer Einzelansicht zurückkommt,
  // steht wieder an der Stelle der Übersicht, an der er vorher war.
  useLayoutEffect(() => {
    window.scrollTo(0, restoreTo.current ?? 0)
    restoreTo.current = null
  }, [view])

  // Auch Workout, Zusammenfassung, Dehnrunde und Atemübung beginnen oben, noch bevor sie zu sehen sind.
  const runningId = running?.id
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [runningId, summaryId, stretching, breath])

  // Läuft kein Workout mehr, ist auch das Blatt wieder in der Ausgangslage.
  useEffect(() => {
    if (running === null) setSheet(null)
  }, [running])

  const start = (workout: WorkoutId) => {
    setUnderTop(-window.scrollY)
    setSheet('in')
    void startWorkout(workout)
  }

  const finish = async (session: Session) => {
    if (busy.current) return
    busy.current = true
    if (!reducedMotion()) {
      setLeaving(true)
      await wait(LEAVE_MS)
    }
    setSummaryId(session.id)
    setLeaving(false)
    try {
      await finishWorkout(session)
    } catch (error) {
      console.error(error)
      setSummaryId(null)
    } finally {
      busy.current = false
    }
  }

  // Erst fährt das Blatt nach unten, dann wird das Workout gelöscht.
  const discard = (session: Session) => {
    if (busy.current) return
    busy.current = true
    setUnderTop(0)
    setSheet('out')
    window.setTimeout(
      () => {
        discardWorkout(session)
          .catch((error) => {
            console.error(error)
            setSheet(null)
          })
          .finally(() => {
            busy.current = false
          })
      },
      reducedMotion() ? 0 : SHEET_OUT_MS,
    )
  }

  // Der Ton muss direkt im Tipp auf „Starten" bereit gemacht werden, sonst bleibt das iPhone still.
  const startStretch = (plan: StretchPlan) => {
    soundOverMute(false)
    unlockTone()
    setStretching(plan)
  }

  const closeStretch = () => {
    releaseTone()
    setMove('back')
    setStretching(null)
  }

  const startBreath = (next: Breath) => {
    soundOverMute(breathSoundOn())
    unlockTone()
    setBreath(next)
  }

  const closeBreath = () => {
    releaseTone()
    setMove('back')
    setBreath(null)
  }

  const sheetEnd = (event: AnimationEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget && event.animationName === 'sheet-in') setSheet('open')
  }

  const openHomePage = (page: HomePage) => go({ tab: 'home', page })
  const openSession = (sessionId: string | null) => go({ tab: 'history', sessionId })
  const openStats = (detail: StatsDetail) => go({ tab: 'stats', detail })
  const openExercises = (detail: ExercisesDetail) => go({ tab: 'exercises', detail })

  if (summaryId) return <Summary sessionId={summaryId} onClose={() => setSummaryId(null)} />
  if (running === undefined) return null
  if (stretching && running === null) {
    return <Stretching plan={stretching} onClose={closeStretch} />
  }
  if (breath && running === null) return <BreathRound breath={breath} onClose={closeBreath} />

  // Während das Blatt fährt, liegen die Bereiche darunter und sind nicht bedienbar.
  const under = running !== null && (sheet === 'in' || sheet === 'out')
  const sheetClass = `sheet${sheet === 'in' ? ' sheet--in' : ''}${sheet === 'out' ? ' sheet--out' : ''}${
    leaving ? ' is-leaving' : ''
  }`

  return (
    <>
      {(running === null || under) && (
        <div
          className={under ? 'underlay' : undefined}
          data-move={move}
          style={under ? { top: underTop } : undefined}
          inert={under}
        >
          {view.tab === 'home' && (
            <Home
              page={view.page}
              onPage={openHomePage}
              onStart={start}
              onOpenSession={openSession}
              onStretch={startStretch}
              onBreath={startBreath}
            />
          )}
          {view.tab === 'history' && <History sessionId={view.sessionId} onSelect={openSession} />}
          {view.tab === 'stats' && <Stats detail={view.detail} onSelect={openStats} />}
          {view.tab === 'exercises' && <Exercises detail={view.detail} onSelect={openExercises} />}
          <TabBar tab={view.tab} onChange={(tab) => go(topOf(tab))} />
        </div>
      )}
      {running && (
        <div className={sheetClass} onAnimationEnd={sheetEnd}>
          <Workout
            session={running}
            fresh={sheet === 'in' || sheet === 'open'}
            onFinish={finish}
            onDiscard={discard}
          />
        </div>
      )}
    </>
  )
}
