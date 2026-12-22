import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ChevronLeft } from 'lucide-react'
import {
  BREATH_PREP_SECONDS,
  BREATHS,
  breathMinutes,
  breathSeconds,
  momentOf,
  PHASES,
  type Breath,
} from '../breathing'
import { formatDecimal } from '../format'
import { DrawnCheck, reducedMotion } from '../motion'
import { DarkStatus } from '../StatusTone'
import { playTone, unlockTone, type Tone } from '../tone'
import { useAwake } from '../useAwake'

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

/** Merkt sich auf dem Gerät, ob die Töne beim Atmen aus sind. Klappt das nicht, sind sie an. */
const SOUND_KEY = 'atmen-toene'

function loadSound(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'aus'
  } catch {
    return true
  }
}

function saveSound(on: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, on ? 'an' : 'aus')
  } catch {
    // Dann gilt die Wahl nur bis zum Schließen des Bildschirms.
  }
}

/** Eine Atemübung mit Abschluss. Sie wird nicht gespeichert. */
export function BreathRound({ breath, onClose }: { breath: Breath; onClose: () => void }) {
  const [done, setDone] = useState(false)
  const [sound, setSound] = useState(loadSound)

  const toggleSound = () => {
    saveSound(!sound)
    setSound(!sound)
  }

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
          sound={sound}
          onSound={toggleSound}
          onDone={() => setDone(true)}
          onStop={onClose}
        />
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

/** So klein ist der Kreis nach dem Ausatmen, 1 ist die volle Größe */
const SMALL = 0.42
/** Der Kreis füllt sein Feld nicht ganz: Außen bleibt Platz für den Hof. */
const FILL = 0.9
/** So viel ist der Hof größer als der Kreis, und so viel pulsiert er beim Halten. */
const HALO = 0.055
const PULSE = 0.03

/** Was gerade zu lesen ist. Es ändert sich höchstens ein paar Mal pro Sekunde. */
interface Shown {
  word: string
  count: string
  line: string
  left: number
}

/**
 * Der Kreis, der den Atem führt. Alles rechnet aus der vergangenen Zeit, nie mit einem Zähler.
 * Der Kreis wird Bild für Bild direkt gezeichnet, React erfährt nur, wenn sich der Text ändert.
 */
function Circle({
  breath,
  sound,
  onSound,
  onDone,
  onStop,
}: {
  breath: Breath
  sound: boolean
  onSound: () => void
  onDone: () => void
  onStop: () => void
}) {
  const total = breathSeconds(breath)
  const [running, setRunning] = useState(true)
  const [shown, setShown] = useState<Shown>({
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
  const halo = useRef<HTMLSpanElement>(null)
  const progress = useRef<HTMLSpanElement>(null)
  // Die Schleife läuft weiter, wenn sich nur der Ton ändert. Deshalb liest sie ihn von hier.
  const soundOn = useRef(sound)
  soundOn.current = sound

  useAwake(running)

  const spentMs = () =>
    time.current.spent + (time.current.startedAt === null ? 0 : Date.now() - time.current.startedAt)

  const tone = (name: Tone) => {
    if (soundOn.current) playTone(name)
  }

  const paint = (open: number, pulse: number) => {
    if (!core.current || !halo.current) return
    if (reducedMotion()) {
      // Ohne Bewegung: Statt zu wachsen, wird der Kreis kräftiger und wieder blasser.
      core.current.style.opacity = String(0.35 + 0.65 * open)
      halo.current.style.opacity = '0'
      return
    }
    const size = (SMALL + (1 - SMALL) * open) * FILL
    core.current.style.transform = `scale(${size})`
    halo.current.style.transform = `scale(${size + HALO + PULSE * pulse})`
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
        left: total,
      }
      paint(0, 0)
    } else {
      const moment = momentOf(breath, seconds)
      if (!moment) return false
      const { round, phase, into, open } = moment
      const key = `${round}-${phase}`
      if (heard.current !== key) {
        heard.current = key
        tone(PHASES[phase].tone)
      }
      next = {
        word: PHASES[phase].word,
        // Gezählt wird nur in ganzen Sekunden. Beim ruhigen Takt (5,5) führt allein der Kreis.
        count: Number.isInteger(breath.beat[phase]) ? String(Math.floor(into) + 1) : '',
        line: `Runde ${round + 1} von ${breath.rounds}`,
        left: Math.ceil(total - seconds),
      }
      paint(open, phase % 2 === 1 ? Math.sin(into * Math.PI) : 0)
    }
    if (progress.current) {
      progress.current.style.transform = `scaleX(${Math.max(0, seconds) / total})`
    }
    setShown((old) =>
      old.word === next.word &&
      old.count === next.count &&
      old.line === next.line &&
      old.left === next.left
        ? old
        : next,
    )
    return true
  }

  // Der Kreis steht schon klein da, bevor das erste Bild zu sehen ist.
  useLayoutEffect(() => paint(0, 0), [])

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
        <div className="wn-br-circle">
          <span className="wn-br-field" />
          <span className="wn-br-halo" ref={halo} />
          <span className="wn-br-core" ref={core} />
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
        <div className="wn-st-more">
          <button type="button" className="wn-quiet" onClick={onSound}>
            {sound ? 'Töne ausschalten' : 'Töne einschalten'}
          </button>
          <button type="button" className="wn-quiet" onClick={onStop}>
            Beenden
          </button>
        </div>
      </footer>
    </>
  )
}
