import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { ChevronLeft } from 'lucide-react'
import {
  BREATH_PREP_SECONDS,
  BREATHS,
  breathMinutes,
  breathSeconds,
  momentOf,
  PHASES,
  type Breath,
  type BreathMoment,
} from '../breathing'
import { formatDecimal } from '../format'
import { DrawnCheck, reducedMotion } from '../motion'
import type { SeaPhase } from '../sea'
import { DarkStatus } from '../StatusTone'
import { playTone, unlockTone, type Tone } from '../tone'
import { useAwake } from '../useAwake'
import { useSea } from '../useSea'
import { createWater, type Water } from '../water'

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
                      className={`is-${PHASES[i].tone}${seconds < NARROW_SECONDS ? ' is-narrow' : ''}`}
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

      <div className="wn-br-notes">
        <p>
          Am besten im Sitzen oder Liegen, nie am Steuer oder im Wasser. Wird dir schwindelig, hör auf
          und atme normal weiter.
        </p>
        <p>Die Übungen folgen dem Buch „Breath – Atem“ von James Nestor.</p>
      </div>
    </main>
  )
}

/**
 * Ein Schalter, den sich das Gerät merkt (Töne, Meeresrauschen). Klappt das Merken nicht, ist er an,
 * und die Wahl gilt nur bis zum Schließen des Bildschirms.
 */
function useSwitch(key: string): [boolean, () => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(key) !== 'aus'
    } catch {
      return true
    }
  })
  const toggle = () => {
    // Der Tipp macht den Ton wieder bereit, falls er unterbrochen war.
    unlockTone()
    try {
      localStorage.setItem(key, on ? 'aus' : 'an')
    } catch {
      // siehe oben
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

/** So lange klingt das Meer nach der Übung aus, in Sekunden */
const SEA_END_SECONDS = 6

/** Eine Atemübung mit Abschluss. Sie wird nicht gespeichert. */
export function BreathRound({ breath, onClose }: { breath: Breath; onClose: () => void }) {
  const [done, setDone] = useState(false)
  const [tones, toggleTones] = useSwitch('atmen-toene')
  const [waves, toggleWaves] = useSwitch('atmen-meer')
  const sea = useSea(waves)

  const again = () => {
    unlockTone()
    setDone(false)
  }

  const night = breath.night ? ' is-night' : ''

  if (!done) {
    return (
      <main className={`wn wn-stretch wn-breath${night}`}>
        {breath.night && <DarkStatus />}
        <Circle
          breath={breath}
          tones={tones}
          sea={sea}
          onDone={() => {
            sea.hush(SEA_END_SECONDS)
            setDone(true)
          }}
        >
          <Switch name="Meer" label="Meeresrauschen" on={waves} onToggle={toggleWaves} />
          <Switch name="Töne" label="Töne zum Wechsel" on={tones} onToggle={toggleTones} />
          <button type="button" className="wn-quiet" onClick={onClose}>
            Beenden
          </button>
        </Circle>
      </main>
    )
  }

  return (
    <main className={`wn wn-summary wn-br-done${night}`}>
      {breath.night && <DarkStatus />}
      <header className="wn-sum-head">
        <div className="wn-sum-mark" aria-hidden="true">
          <DrawnCheck size={30} />
        </div>
        <p className="wn-detail">{breath.name}</p>
        <h1>{breath.night ? 'Gute Nacht' : 'Geschafft'}</h1>
        <p className="wn-detail">
          {breath.rounds} Runden · {shortClock(breathSeconds(breath))} Minuten
        </p>
      </header>
      <button type="button" className="wn-primary" onClick={onClose}>
        Fertig
      </button>
      <button type="button" className="wn-quiet" onClick={again}>
        Noch einmal
      </button>
    </main>
  )
}

/** So weit reicht der Kreis nach dem Ausatmen und nach dem Einatmen. 1 ist der Rand des Feldes. */
const SMALL = 0.41
const LARGE = 0.9
/** So schnell trocknet der Sand, über den die Welle gelaufen ist, in Sekunden */
const DRY_SECONDS = 1.6
/** Ein Abschnitt, der so viele Sekunden dauert oder kürzer ist, lässt das Wasser voll strömen. */
const FAST_SECONDS = 4

/** Wie das Meer in den Abschnitten aus PHASES klingt */
const SEA_PHASES: SeaPhase[] = ['in', 'full', 'out', 'empty']

/** Welche Linie gerade das Ziel ist: beim Einatmen die äußere, beim Ausatmen die innere */
const GOALS: Record<number, string> = { 0: ' to-outer', 2: ' to-inner' }

/** Was gerade zu lesen ist. Es ändert sich höchstens ein paar Mal pro Sekunde. */
interface Shown {
  /** Platz in PHASES, -1 = noch vor dem ersten Atemzug */
  phase: number
  word: string
  count: string
  line: string
  left: number
}

/**
 * Der Kreis, der den Atem führt: eine Welle auf Sand (src/water.ts). Zwei Linien zeigen, wo sie beim
 * Einatmen und beim Ausatmen stoppt. Beim Halten läuft ein Bogen auf der Linie einmal herum.
 * Alles rechnet aus der vergangenen Zeit, nie mit einem Zähler. Der Kreis wird Bild für Bild direkt
 * gezeichnet, React erfährt nur, wenn sich der Text ändert.
 */
function Circle({
  breath,
  tones,
  sea,
  onDone,
  children,
}: {
  breath: Breath
  tones: boolean
  sea: ReturnType<typeof useSea>
  onDone: () => void
  /** Die Schaltflächen unter der Hauptaktion */
  children: ReactNode
}) {
  const total = breathSeconds(breath)
  const [running, setRunning] = useState(true)
  const [shown, setShown] = useState<Shown>({
    phase: -1,
    word: 'Gleich',
    count: String(BREATH_PREP_SECONDS),
    line: 'Mach es dir bequem',
    left: total,
  })
  /** startedAt = Beginn des laufenden Stücks (null = angehalten), spent = Zeit davor, in ms */
  const time = useRef<{ startedAt: number | null; spent: number }>({ startedAt: Date.now(), spent: 0 })
  /** Der Abschnitt, für den der Ton schon kam */
  const heard = useRef('')
  const core = useRef<HTMLSpanElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const arc = useRef<SVGCircleElement>(null)
  const progress = useRef<HTMLSpanElement>(null)
  // Ohne Wasser (Bewegung reduziert oder vom Gerät nicht unterstützt) steht da ein einfacher Kreis.
  const water = useRef<Water | null>(null)
  const [hasWater, setHasWater] = useState(false)
  /** Stand beim letzten Bild: vergangene Sekunden und bis wohin der Sand nass war */
  const last = useRef({ seconds: 0, wet: 0 })
  // Die Schleife läuft weiter, wenn sich nur der Ton ändert. Deshalb liest sie ihn von hier.
  const tonesOn = useRef(tones)
  tonesOn.current = tones

  useAwake(running)

  const spentMs = () =>
    time.current.spent + (time.current.startedAt === null ? 0 : Date.now() - time.current.startedAt)

  const tone = (name: Tone) => {
    if (tonesOn.current) playTone(name)
  }

  /** Zeichnet Welle und Bogen. null = noch vor dem ersten Atemzug */
  const paint = (moment: BreathMoment | null) => {
    const { phase, share, open } = moment ?? { phase: -1, share: 0, open: 0 }
    const reach = SMALL + (LARGE - SMALL) * open
    const still = reducedMotion()

    if (water.current) {
      const seconds = spentMs() / 1000
      const dried = Math.exp((last.current.seconds - seconds) / DRY_SECONDS)
      const wet = reach + Math.max(0, last.current.wet - reach) * Math.min(1, dried)
      last.current = { seconds, wet }
      const rush = moment
        ? Math.sin(Math.PI * share) * Math.min(1, FAST_SECONDS / breath.beat[phase])
        : 0
      const flow = phase === 0 ? rush : phase === 2 ? -rush : 0
      water.current.draw({ seconds, reach, wet, flow })
    } else if (core.current) {
      // Ohne Bewegung: Statt zu wachsen, wird der Kreis kräftiger und wieder blasser.
      if (still) core.current.style.opacity = String(0.35 + 0.65 * open)
      else core.current.style.transform = `scale(${reach})`
    }

    if (arc.current) {
      // Beim Halten zeigt der Bogen, wie lange noch. Ohne Bewegung tut er das bei jedem Abschnitt.
      const visible = phase % 2 === 1 || (still && moment !== null)
      arc.current.style.opacity = visible ? '1' : '0'
      if (visible) {
        arc.current.setAttribute('r', String(100 * (phase === 3 && !still ? SMALL : LARGE)))
        arc.current.style.strokeDashoffset = String(1 - share)
      }
    }
  }

  /** Zeichnet den jetzigen Stand. false = Die Übung ist zu Ende. */
  const draw = (): boolean => {
    const seconds = spentMs() / 1000 - BREATH_PREP_SECONDS
    let next: Shown
    if (seconds < 0) {
      next = {
        phase: -1,
        word: 'Gleich',
        count: String(Math.ceil(-seconds)),
        line: 'Mach es dir bequem',
        left: total,
      }
      paint(null)
      sea.follow('davor', 'calm', -seconds)
    } else {
      const moment = momentOf(breath, seconds)
      if (!moment) return false
      const { round, phase, into } = moment
      const key = `${round}-${phase}`
      if (heard.current !== key) {
        heard.current = key
        tone(PHASES[phase].tone)
      }
      sea.follow(key, SEA_PHASES[phase], breath.beat[phase] - into)
      next = {
        phase,
        word: PHASES[phase].word,
        // Gezählt wird nur in ganzen Sekunden. Beim ruhigen Takt (5,5) führt allein der Kreis.
        count: Number.isInteger(breath.beat[phase]) ? String(Math.floor(into) + 1) : '',
        line: `Runde ${round + 1} von ${breath.rounds}`,
        left: Math.ceil(total - seconds),
      }
      paint(moment)
    }
    if (progress.current) {
      progress.current.style.transform = `scaleX(${Math.max(0, seconds) / total})`
    }
    setShown((old) =>
      old.phase === next.phase &&
      old.count === next.count &&
      old.line === next.line &&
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

  // Das Wasser steht schon klein da, bevor das erste Bild zu sehen ist. Das iPhone nimmt der App die
  // Grafikeinheit manchmal weg, während sie im Hintergrund ist. Dann springt der einfache Kreis ein,
  // und sobald sie wieder frei ist, wird das Wasser neu aufgebaut.
  useLayoutEffect(() => {
    const field = canvas.current
    if (!field) return
    const fill = () => {
      water.current = reducedMotion() ? null : createWater(field)
      setHasWater(water.current !== null)
      repaint()
    }
    const lose = (event: Event) => {
      event.preventDefault()
      water.current = null
      setHasWater(false)
      repaint()
    }
    fill()
    field.addEventListener('webglcontextlost', lose)
    field.addEventListener('webglcontextrestored', fill)
    // Beim Drehen des iPhones ändert sich die Größe, auch während einer Pause.
    window.addEventListener('resize', repaint)
    return () => {
      field.removeEventListener('webglcontextlost', lose)
      field.removeEventListener('webglcontextrestored', fill)
      window.removeEventListener('resize', repaint)
      water.current?.dispose()
      water.current = null
    }
  }, [])

  useEffect(() => {
    if (!running) return
    let frame = 0
    const loop = () => {
      if (draw()) {
        frame = requestAnimationFrame(loop)
      } else {
        tone('rest')
        onDone()
      }
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [running])

  const pause = () => {
    if (time.current.startedAt === null) return
    time.current = { startedAt: null, spent: spentMs() }
    sea.hush(0.5)
    setRunning(false)
  }

  const resume = () => {
    // Der Tipp macht auch den Ton wieder bereit, falls er unterbrochen war.
    unlockTone()
    time.current = { startedAt: Date.now(), spent: time.current.spent }
    setRunning(true)
  }

  // Verschwindet die App vom Bildschirm (Sperre, Anruf, andere App), hält die Übung an.
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === 'hidden') pause()
      else repaint()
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

      <div className="wn-st-body">
        <div className={`wn-br-circle${hasWater ? ' has-water' : ''}${GOALS[shown.phase] ?? ''}`}>
          <span className="wn-br-field" />
          <span className="wn-br-core" ref={core} />
          <canvas className="wn-br-water" ref={canvas} aria-hidden="true" />
          <svg className="wn-br-lines" viewBox="-100 -100 200 200" fill="none" aria-hidden="true">
            <circle className="is-outer" r={100 * LARGE} />
            <circle className="is-inner" r={100 * SMALL} />
            <circle className="is-arc" ref={arc} pathLength="1" transform="rotate(-90)" />
          </svg>
          <p className="wn-br-word">
            {/* Vorlese-Funktionen sagen bei jedem Wechsel das Wort an, nicht jede Sekunde. */}
            <span role="status">{shown.word}</span>
            <span className="wn-br-count" aria-hidden="true">
              {shown.count}
            </span>
          </p>
        </div>
        <p className="wn-br-tip">{breath.tip}</p>
      </div>

      <footer className="wn-st-foot">
        <button type="button" className="wn-primary" onClick={running ? pause : resume}>
          {running ? 'Pausieren' : 'Weiter atmen'}
        </button>
        <div className="wn-st-more">{children}</div>
      </footer>
    </>
  )
}
