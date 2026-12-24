import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft } from 'lucide-react'
import { loadSea, SHORT_HOLD } from '../breathSound'
import {
  BREATH_PREP_SECONDS,
  BREATHS,
  breathMinutes,
  breathSeconds,
  daytimeAt,
  momentOf,
  partAfter,
  PHASES,
  type Breath,
  type BreathMoment,
  type Daytime,
} from '../breathing'
import { formatDecimal } from '../format'
import { saveBreathRound } from '../actions'
import { Dialog } from '../Dialog'
import { DoneMark } from '../Enso'
import { reducedMotion } from '../motion'
import { POINTS_BREATH } from '../points'
import { breathedToday } from '../queries'
import { NIGHT_TONE, StatusTone } from '../StatusTone'
import { unlockTone } from '../tone'
import { TreeBand } from '../TreeBand'
import { useAwake } from '../useAwake'
import { SEA_SWITCH, switchOn, TONES_SWITCH, useBreathSound } from '../useBreathSound'
import { createWave, type Wave } from '../wave'

/** Unter so vielen Sekunden ist der letzte Abschnitt schmaler als seine Beschriftung. */
const NARROW_SECONDS = 3

/** Sekunden als 0:45 oder 1:20 */
const shortClock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/** Auswahl der Atemübungen. Die Balken zeigen, wie lang jeder Abschnitt eines Atemzugs ist. */
export function Breathing({
  onBack,
  onStart,
}: {
  onBack: () => void
  onStart: (breath: Breath) => void
}) {
  // Die Aufnahmen vom Meer liegen so schon bereit, wenn die Übung beginnt.
  useEffect(() => {
    loadSea().catch(() => {})
  }, [])

  return (
    <main className="wn wn-page">
      <button type="button" className="wn-back" onClick={onBack}>
        <ChevronLeft size={24} strokeWidth={1.5} aria-hidden="true" />
        Start
      </button>

      <header className="wn-page-head">
        <h1 className="wn-title">Atmen</h1>
      </header>

      <ul className="wn-br-list">
        {BREATHS.map((breath) => {
          const minutes = breathMinutes(breath)
          return (
            <li key={breath.id}>
              <div className="wn-weight">
                <div className="wn-copy">
                  <h2 className="wn-label">{breath.name}</h2>
                  <p className="wn-detail">
                    {`${breath.when}\u00a0· rund ${minutes} ${minutes === 1 ? 'Minute' : 'Minuten'}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onStart(breath)}
                  aria-label={`${breath.name} starten`}
                >
                  Starten
                </button>
              </div>
              <div className="wn-br-beat">
                {breath.beat.map((seconds, i) =>
                  seconds > 0 ? (
                    <span
                      key={i}
                      className={`is-${PHASES[i].part}${seconds < NARROW_SECONDS ? ' is-narrow' : ''}`}
                      style={{ '--seconds': seconds } as CSSProperties}
                    >
                      {formatDecimal(seconds)} {PHASES[i].short}
                    </span>
                  ) : null,
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </main>
  )
}

/**
 * Ein Schalter, den sich das Gerät merkt (Töne, Meeresrauschen). Klappt das Merken nicht, ist er an,
 * und die Wahl gilt nur bis zum Schließen des Bildschirms.
 */
function useSwitch(key: string): [boolean, () => void] {
  const [on, setOn] = useState(() => switchOn(key))
  const toggle = () => {
    // Der Tipp macht den Ton wieder bereit, falls er unterbrochen war.
    unlockTone()
    try {
      localStorage.setItem(key, on ? 'aus' : 'an')
    } catch {
      // Dann gilt die Wahl nur bis zum Schließen.
    }
    setOn(!on)
  }
  return [on, toggle]
}

/** Schalter in der Fußzeile: Der unterstrichene Stand wechselt mit einem Tipp. */
function Switch({
  name,
  label,
  on,
  onToggle,
}: {
  name: string
  label: string
  on: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      className="wn-quiet wn-br-switch"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
    >
      {name}
      <span>{on ? 'an' : 'aus'}</span>
    </button>
  )
}

/** Eine Atemübung mit Abschluss. Festgehalten wird sie, sobald sie zu Ende ist. */
export function BreathRound({ breath, onClose }: { breath: Breath; onClose: () => void }) {
  const [done, setDone] = useState(false)
  // Punkte für den Baum. null = noch nicht gespeichert
  const [earned, setEarned] = useState<number | null>(null)
  const [saveFailed, setSaveFailed] = useState(false)
  // Gilt für die ganze Übung: Sie wird nicht mittendrin dunkel.
  const [daytime, setDaytime] = useState(() => daytimeAt(Date.now()))
  const [tones, toggleTones] = useSwitch(TONES_SWITCH)
  const [sea, toggleSea] = useSwitch(SEA_SWITCH)
  const sound = useBreathSound(breath.bedtime === true, sea, tones)

  const again = () => {
    unlockTone()
    setDaytime(daytimeAt(Date.now()))
    setDone(false)
    setEarned(null)
    setSaveFailed(false)
  }

  const dark = daytime === 'night'
  const night = dark ? ' is-night' : ''

  if (!done) {
    return (
      <main className={`wn wn-stretch wn-breath${night}`}>
        {dark && <StatusTone color={NIGHT_TONE} />}
        <Round
          breath={breath}
          daytime={daytime}
          tones={tones}
          sound={sound}
          onClose={onClose}
          onDone={() => {
            sound.finish()
            setDone(true)
            saveBreathRound(breath.id).then(setEarned, (error) => {
              console.error(error)
              setSaveFailed(true)
            })
          }}
        >
          <Switch name="Meer" label="Meeresrauschen" on={sea} onToggle={toggleSea} />
          <Switch name="Töne" label="Töne zum Mitatmen" on={tones} onToggle={toggleTones} />
        </Round>
      </main>
    )
  }

  return (
    <main className={`wn wn-summary wn-br-done${night}`}>
      {dark && <StatusTone color={NIGHT_TONE} />}
      <header className="wn-sum-head">
        <DoneMark />
        <p className="wn-detail">{breath.name}</p>
        <h1>{breath.bedtime && dark ? 'Gute Nacht' : 'Geschafft'}</h1>
        <p className="wn-detail">
          {breath.rounds} Runden · {shortClock(breathSeconds(breath))} Minuten
        </p>
      </header>

      {saveFailed ? (
        <p className="wn-error" role="alert">
          Die Übung konnte nicht gespeichert werden.
        </p>
      ) : (
        <TreeBand daytime={daytime} gained={earned === null ? null : { points: earned, blooms: 0 }} />
      )}

      <button type="button" className="wn-primary" onClick={onClose}>
        Fertig
      </button>
      <button type="button" className="wn-quiet" onClick={again}>
        Noch einmal
      </button>
    </main>
  )
}

/** Dauert ein Bild im Schnitt länger als so viele Millisekunden, wird gröber gezeichnet: erst ab dem einen, dann ab dem anderen Wert. 33 sind normal, wenn das iPhone Strom spart. */
const SLOW_MS = [40, 60]
/** Über so viele Bilder wird gemessen, bevor sich etwas ändert */
const MEASURED = 45

/** Was gerade zu lesen ist. Es ändert sich höchstens ein paar Mal pro Sekunde. */
interface Shown {
  word: string
  count: string
  line: string
  tip: string
  left: number
}

/**
 * Der Satz unter der Zahl. In den ersten Atemzügen erklärt er, was man hört, solange man noch zusieht.
 * Danach geht es mit geschlossenen Augen, und es steht der Hinweis zur Übung da.
 */
function tipOf(breath: Breath, tones: boolean, round: number, phase: number): string {
  if (!tones || phase < 0 || round > 2) return breath.tip
  // Ein kurzes Halten beginnt ohne den tiefen Ton.
  if (round === 0) return phase === 3 && breath.beat[3] < SHORT_HOLD ? 'Du hörst: Es wird still' : PHASES[phase].hear
  if (round === 1) return 'Zwei weiche Töne heißen: Gleich geht es weiter'
  return 'Jetzt geht es auch mit geschlossenen Augen'
}

/**
 * Der laufende Teil: ein rundes Fenster mit der Welle (src/wave.ts), darunter Wort und Zahl. Alles
 * rechnet aus der vergangenen Zeit, nie mit einem Zähler. Die Welle wird Bild für Bild direkt
 * gezeichnet, React erfährt nur, wenn sich der Text ändert.
 */
function Round({
  breath,
  daytime,
  tones,
  sound,
  onDone,
  onClose,
  children,
}: {
  breath: Breath
  daytime: Daytime
  tones: boolean
  sound: ReturnType<typeof useBreathSound>
  onDone: () => void
  /** Schließt die Übung, bevor sie zu Ende ist */
  onClose: () => void
  /** Die Schalter unter der Hauptaktion, neben „Beenden" */
  children: ReactNode
}) {
  const total = breathSeconds(breath)
  const [running, setRunning] = useState(true)
  const [asking, setAsking] = useState(false)
  const resumeAfterAsk = useRef(false)
  // Punkte gibt es einmal am Tag. Danach steht in der Rückfrage nichts mehr davon.
  const today = useLiveQuery(breathedToday, [])
  const [shown, setShown] = useState<Shown>({
    word: 'Gleich',
    count: String(BREATH_PREP_SECONDS),
    line: 'Mach es dir bequem',
    tip: breath.tip,
    left: total,
  })
  /** startedAt = Beginn des laufenden Stücks (null = angehalten), spent = Zeit davor, in ms */
  const time = useRef<{ startedAt: number | null; spent: number }>({ startedAt: Date.now(), spent: 0 })
  const canvas = useRef<HTMLCanvasElement>(null)
  const wave = useRef<Wave | null>(null)
  /** So oft wurde schon gröber gestellt, auch über Pausen hinweg */
  const grade = useRef(0)
  const progress = useRef<HTMLSpanElement>(null)
  // Die Schleife läuft weiter, wenn sich nur der Ton ändert. Deshalb liest sie ihn von hier.
  const tonesOn = useRef(tones)
  tonesOn.current = tones

  useAwake(running)

  const spentMs = () =>
    time.current.spent + (time.current.startedAt === null ? 0 : Date.now() - time.current.startedAt)

  /** Zeichnet die Welle. null = noch vor dem ersten Atemzug */
  const paint = (moment: BreathMoment | null) => {
    const seconds = spentMs() / 1000
    const still = reducedMotion()
    // Bei „Bewegung reduzieren" rückt die Sonne nur mit jedem Abschnitt weiter.
    const gone = seconds - BREATH_PREP_SECONDS - (still && moment ? moment.into : 0)
    wave.current?.draw({
      seconds,
      done: Math.min(1, Math.max(0, gone / total)),
      phase: moment?.phase ?? -1,
      share: moment?.share ?? 0,
      open: moment?.open ?? 0,
      length: moment ? breath.beat[moment.phase] : BREATH_PREP_SECONDS,
      still,
    })
  }

  /** Zeichnet den jetzigen Stand. false = Die Übung ist zu Ende. */
  const draw = (): boolean => {
    const seconds = spentMs() / 1000 - BREATH_PREP_SECONDS
    let next: Shown
    if (seconds < 0) {
      next = {
        word: 'Gleich',
        count: String(Math.ceil(-seconds)),
        line: 'Mach es dir bequem',
        tip: breath.tip,
        left: total,
      }
      paint(null)
      sound.follow('davor', {
        part: 'before',
        length: BREATH_PREP_SECONDS,
        into: BREATH_PREP_SECONDS + seconds,
        round: 0,
        next: 'in',
      })
    } else {
      const moment = momentOf(breath, seconds)
      if (!moment) return false
      const { round, phase, into } = moment
      const length = breath.beat[phase]
      paint(moment)
      sound.follow(`${round}-${phase}`, {
        part: PHASES[phase].part,
        length,
        into,
        round,
        next: partAfter(breath, round, phase),
      })
      next = {
        word: PHASES[phase].word,
        // Gezählt wird nur in ganzen Sekunden. Beim ruhigen Takt (5,5) führt allein die Welle.
        count: Number.isInteger(length) ? String(Math.floor(into) + 1) : '',
        line: `Runde ${round + 1} von ${breath.rounds}`,
        tip: tipOf(breath, tonesOn.current, round, phase),
        left: Math.ceil(total - seconds),
      }
    }
    if (progress.current) {
      progress.current.style.transform = `scaleX(${Math.max(0, seconds) / total})`
    }
    setShown((old) =>
      old.word === next.word &&
      old.count === next.count &&
      old.line === next.line &&
      old.tip === next.tip &&
      old.left === next.left
        ? old
        : next,
    )
    return true
  }

  /** Zeichnet den Stand noch einmal, ohne dass die Zeit läuft */
  const repaint = () => {
    const seconds = spentMs() / 1000 - BREATH_PREP_SECONDS
    paint(seconds < 0 ? null : momentOf(breath, seconds))
  }

  // Das ruhige Meer steht schon da, bevor das erste Bild zu sehen ist.
  useLayoutEffect(() => {
    if (!canvas.current) return
    wave.current = createWave(canvas.current, daytime)
    repaint()
    // Beim Drehen des iPhones ändert sich die Größe, auch während einer Pause.
    const size = new ResizeObserver(repaint)
    size.observe(canvas.current)
    return () => {
      size.disconnect()
      wave.current = null
    }
  }, [])

  useEffect(() => {
    if (!running) return
    let frame = 0
    let before = 0
    let count = 0
    let spent = 0
    /** Kommt das Gerät nicht mit, wird gröber gezeichnet. */
    const measure = (now: number) => {
      const ms = now - before
      before = now
      // Nach einer Unterbrechung sagt der Abstand nichts über das Zeichnen.
      if (ms > 250) return
      spent += ms
      if (++count < MEASURED) return
      if (spent / count > (SLOW_MS[grade.current] ?? Infinity) && wave.current?.coarser()) grade.current++
      count = 0
      spent = 0
    }
    const loop = (now: number) => {
      // Schon angehalten, nur noch nicht neu gezeichnet: Ein Bild mehr würde den Klang wieder wecken.
      if (time.current.startedAt === null) return
      measure(now)
      if (draw()) frame = requestAnimationFrame(loop)
      else onDone()
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [running])

  const pause = () => {
    if (time.current.startedAt === null) return
    time.current = { startedAt: null, spent: spentMs() }
    sound.hush(0.5)
    setRunning(false)
  }

  const resume = () => {
    if (time.current.startedAt !== null) return
    // Der Tipp macht auch den Ton wieder bereit, falls er unterbrochen war.
    unlockTone()
    wave.current?.refresh()
    time.current = { startedAt: Date.now(), spent: time.current.spent }
    setRunning(true)
  }

  const askEnd = () => {
    // Vor dem ersten Atemzug ist noch nichts verloren: gleich schließen, ohne Rückfrage.
    if (spentMs() < BREATH_PREP_SECONDS * 1000) {
      onClose()
      return
    }
    resumeAfterAsk.current = time.current.startedAt !== null
    pause()
    setAsking(true)
  }

  const keepGoing = () => {
    setAsking(false)
    if (resumeAfterAsk.current) resume()
  }

  // Verschwindet die App vom Bildschirm (Sperre, Anruf, andere App), hält die Übung an.
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === 'hidden') pause()
      else {
        // Im Hintergrund kann das iPhone die Zeichenflächen geleert haben, ohne es zu melden.
        wave.current?.refresh()
        repaint()
      }
    }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])

  return (
    <>
      <header className="wn-st-head">
        <div>
          <h1 className="wn-wk-plan">{breath.name}</h1>
          <p className="wn-detail">{running ? shown.line : 'Pause'}</p>
        </div>
        <p className="wn-detail">Noch {shortClock(shown.left)}</p>
        <div className="wn-wk-progress" aria-hidden="true">
          <span ref={progress} style={{ transform: 'scaleX(0)' }} />
        </div>
      </header>

      <div className="wn-br-body">
        <div className="wn-br-window">
          <canvas ref={canvas} aria-hidden="true" />
        </div>
        <p className="wn-br-word">
          {/* Vorlese-Funktionen sagen bei jedem Wechsel das Wort an, nicht jede Sekunde. */}
          <span role="status">{shown.word}</span>
          <span className="wn-br-count" aria-hidden="true">
            {shown.count}
          </span>
        </p>
        <p className="wn-br-tip">{shown.tip}</p>
      </div>

      <footer className="wn-st-foot">
        <button type="button" className="wn-primary" onClick={running ? pause : resume}>
          {running ? 'Pausieren' : 'Weiter atmen'}
        </button>
        <div className="wn-st-more">
          {children}
          <button type="button" className="wn-quiet" onClick={askEnd} aria-haspopup="dialog">
            Beenden
          </button>
        </div>
      </footer>

      {asking && (
        <Dialog sheet night={daytime === 'night'} title="Übung beenden?" onClose={keepGoing}>
          <p>
            {today
              ? 'Die Punkte für heute hast du schon.'
              : `Die ${POINTS_BREATH} Punkte für deinen Baum gibt es nur, wenn du bis zum Ende atmest.`}
          </p>
          <div className="wn-dialog__actions">
            <button type="button" className="wn-primary" onClick={keepGoing}>
              Weiter atmen
            </button>
            <button type="button" className="wn-quiet" onClick={onClose}>
              Übung beenden
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}
