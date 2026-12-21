import { useEffect, useRef, useState } from 'react'
import { saveStretchRound } from '../actions'
import { Dialog } from '../Dialog'
import { ExerciseFigure } from '../ExerciseFigure'
import { formatClock, formatLongDate } from '../format'
import { DrawnCheck } from '../motion'
import { MIN_ROUND_SECONDS, STEPS, STRETCHES } from '../stretching'
import { playTone, unlockTone } from '../tone'

/** prep = Zeit zum Einrichten, hold = es wird gedehnt */
type Phase = 'prep' | 'hold'

/**
 * Der Stand der Runde. Die Zeit wird nie heruntergezählt, sondern immer aus dem Zeitpunkt
 * berechnet, an dem die Phase endet. So stimmt sie auch, wenn das iPhone kurz stockt.
 */
interface Run {
  /** Abschnitt der Runde (Platz in STEPS). Steht er auf STEPS.length, ist die Runde zu Ende. */
  index: number
  phase: Phase
  /** Läuft: Zeitpunkt, an dem die Phase endet. null = angehalten oder zu Ende */
  endsAt: number | null
  /** Angehalten: so viele Millisekunden der Phase sind noch übrig */
  left: number
  /** Je Abschnitt: so viele Millisekunden wurden wirklich gedehnt */
  held: number[]
}

/** So oft schaut der Timer auf die Uhr, in Millisekunden */
const TICK_MS = 200

/**
 * Größe und Strichstärke der Figur in px. Wird der Platz knapp, verkleinert das CSS
 * beides zusammen (`.wn-st-body .figure` in src/walnut.css, dort steht dieselbe Größe).
 */
const FIGURE_SIZE = 172
const FIGURE_WEIGHT = 3.25

const phaseMs = (index: number, phase: Phase) =>
  (phase === 'prep' ? STEPS[index].prep : STEPS[index].seconds) * 1000

const stepMs = (index: number) => phaseMs(index, 'prep') + phaseMs(index, 'hold')

const TOTAL_MS = STEPS.reduce((sum, _, i) => sum + stepMs(i), 0)

/** Anfang eines Abschnitts: Erst wird eingerichtet. Nach dem letzten ist die Runde zu Ende. */
function begin(index: number, held: number[], now: number): Run {
  if (index >= STEPS.length) return { index: STEPS.length, phase: 'prep', endsAt: null, left: 0, held }
  return { index, phase: 'prep', endsAt: now + phaseMs(index, 'prep'), left: 0, held }
}

const remaining = (run: Run, now: number) =>
  run.endsAt === null ? run.left : Math.max(0, run.endsAt - now)

/** true = Es wurde lange genug gedehnt, die Runde zählt. */
const enough = (held: number[]) =>
  Math.floor(held.reduce((sum, ms) => sum + ms, 0) / 1000) >= MIN_ROUND_SECONDS

/** Sekunden als 0:45 oder 1:20 */
const shortClock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/**
 * Hält den Bildschirm an, solange die Zeit läuft. Kann das Gerät das nicht, passiert nichts:
 * Dann schaltet sich der Bildschirm wie gewohnt ab, und der Timer hält an.
 */
function useAwake(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let gone = false
    const request = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (gone) void next.release()
        else lock = next
      } catch {
        // Zum Beispiel im Stromsparmodus. Der Timer läuft trotzdem.
      }
    }
    void request()
    // Geht die App in den Hintergrund, gibt das iPhone den Bildschirm frei. Danach neu anfragen.
    const back = () => {
      if (document.visibilityState === 'visible') void request()
    }
    document.addEventListener('visibilitychange', back)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', back)
      void lock?.release().catch(() => {})
    }
  }, [active])
}

interface Props {
  onClose: () => void
}

/**
 * Die Dehnrunde mit Timer. Vor jedem Abschnitt bleibt kurz Zeit zum Einrichten, dann läuft
 * die Zeit und springt von selbst weiter. Gespeichert wird nur eine zu Ende gebrachte Runde.
 */
export function Stretching({ onClose }: Props) {
  const [run, setRun] = useState<Run>(() =>
    begin(
      0,
      STEPS.map(() => 0),
      Date.now(),
    ),
  )
  const [now, setNow] = useState(() => Date.now())
  const [asking, setAsking] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  // Der gültige Stand. Jede Änderung rechnet von hier aus, nicht vom Stand auf dem Bildschirm.
  const current = useRef(run)
  const resumeAfterAsk = useRef(false)
  const saved = useRef(false)

  const change = (next: Run) => {
    current.current = next
    setRun(next)
    setNow(Date.now())
  }

  const finished = run.index >= STEPS.length
  const running = run.endsAt !== null
  const total = run.held.reduce((sum, ms) => sum + ms, 0)
  const totalSeconds = Math.floor(total / 1000)
  // Wer fast alles überspringt, hat nicht gedehnt: Dann gibt es keinen Abschluss und keinen Eintrag.
  const counts = enough(run.held)

  useAwake(running)

  // Solange die Zeit läuft: auf die Uhr schauen und am Ende einer Phase weiterspringen.
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => {
      const r = current.current
      if (r.endsAt === null) return
      const t = Date.now()
      if (t < r.endsAt) {
        setNow(t)
      } else if (r.phase === 'prep') {
        playTone('start')
        change({ ...r, phase: 'hold', endsAt: t + phaseMs(r.index, 'hold') })
      } else {
        const held = r.held.map((ms, i) => (i === r.index ? phaseMs(i, 'hold') : ms))
        const next = begin(r.index + 1, held, t)
        playTone(next.index >= STEPS.length && enough(held) ? 'done' : 'end')
        change(next)
      }
    }, TICK_MS)
    return () => window.clearInterval(id)
  }, [running])

  const pause = () => {
    const r = current.current
    if (r.endsAt !== null) change({ ...r, endsAt: null, left: remaining(r, Date.now()) })
  }

  const resume = () => {
    const r = current.current
    if (r.endsAt !== null || r.index >= STEPS.length) return
    // Der Tipp macht auch den Ton wieder bereit, falls er unterbrochen war.
    unlockTone()
    change({ ...r, endsAt: Date.now() + r.left })
  }

  // Verschwindet die App vom Bildschirm (Sperre, Anruf, andere App), hält der Timer an.
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === 'hidden') pause()
    }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])

  // Ist die Runde zu Ende, wird sie einmal gespeichert. Zählt sie nicht, schließt der Bildschirm.
  useEffect(() => {
    if (!finished || saved.current) return
    saved.current = true
    if (!counts) {
      onClose()
      return
    }
    saveStretchRound(totalSeconds).catch((error) => {
      console.error(error)
      setSaveFailed(true)
    })
  }, [finished])

  const skip = () => {
    const r = current.current
    if (r.index >= STEPS.length) return
    unlockTone()
    const t = Date.now()
    // Was von diesem Abschnitt schon gedehnt ist, zählt mit.
    const done = r.phase === 'hold' ? phaseMs(r.index, 'hold') - remaining(r, t) : 0
    const held = r.held.map((ms, i) => (i === r.index ? done : ms))
    const next = begin(r.index + 1, held, t)
    if (next.index >= STEPS.length && enough(held)) playTone('done')
    change(next)
  }

  const askEnd = () => {
    const r = current.current
    // Ganz am Anfang ist noch nichts verloren: gleich schließen, ohne Rückfrage.
    if (r.index === 0 && r.phase === 'prep') {
      onClose()
      return
    }
    resumeAfterAsk.current = r.endsAt !== null
    pause()
    setAsking(true)
  }

  const keepGoing = () => {
    setAsking(false)
    if (resumeAfterAsk.current) resume()
  }

  if (finished) {
    if (!counts) return null
    const rows = STRETCHES.map((stretch) => {
      const ms = STEPS.reduce((sum, s, i) => (s.stretch === stretch ? sum + run.held[i] : sum), 0)
      return { id: stretch.id, name: stretch.name, seconds: Math.floor(ms / 1000) }
    })
    return (
      <main className="wn wn-summary">
        <header className="wn-sum-head">
          <div className="wn-sum-mark" aria-hidden="true">
            <DrawnCheck size={30} />
          </div>
          <p className="wn-detail">Dehnen · {formatLongDate(now)}</p>
          <h1>Geschafft</h1>
          <p className="wn-sum-clock">{formatClock(total)}</p>
          <p className="wn-detail">Dehnzeit</p>
        </header>

        <ul className="wn-values wn-st-done">
          {rows.map((row) => (
            <li key={row.id}>
              <span>{row.name}</span>
              <span>{row.seconds > 0 ? shortClock(row.seconds) : 'übersprungen'}</span>
            </li>
          ))}
        </ul>

        {saveFailed && (
          <p className="wn-error" role="alert">
            Die Runde konnte nicht gespeichert werden.
          </p>
        )}

        <button type="button" className="wn-primary" onClick={onClose}>
          Fertig
        </button>
      </main>
    )
  }

  const step = STEPS[run.index]
  const after = STEPS[run.index + 1]
  const leftMs = remaining(run, now)
  const seconds = Math.ceil(leftMs / 1000)
  const prep = run.phase === 'prep'

  // Wie weit die ganze Runde ist, mit Einrichten.
  const before = STEPS.reduce((sum, _, i) => (i < run.index ? sum + stepMs(i) : sum), 0)
  const elapsed = before + (prep ? phaseMs(run.index, 'prep') : stepMs(run.index)) - leftMs
  // Gerundet wie auf der Startseite („rund 7 Minuten"), am Ende bleibt es bei 1.
  const restMinutes = Math.max(1, Math.round((TOTAL_MS - elapsed) / 60000))

  const phaseText = !running ? 'Pause' : prep ? 'Bereit machen' : 'Dehnen'
  const afterText = !after
    ? 'Letzte Übung'
    : after.stretch === step.stretch
      ? 'Danach: andere Seite'
      : `Danach: ${after.stretch.name}`

  return (
    <main className="wn wn-stretch">
      <header className="wn-st-head">
        <div>
          <p className="wn-wk-plan">Dehnen</p>
          <p className="wn-detail">
            Übung {step.number} von {STRETCHES.length}
          </p>
        </div>
        <p className="wn-detail">Noch {restMinutes} Min.</p>
        <div className="wn-wk-progress" aria-hidden="true">
          <span style={{ transform: `scaleX(${Math.min(1, elapsed / TOTAL_MS)})` }} />
        </div>
      </header>

      <div className="wn-st-body">
        {/* Mit jedem Abschnitt neu: Die Figur beginnt wieder in der lockeren Haltung. */}
        <ExerciseFigure
          key={run.index}
          id={step.stretch.id}
          size={FIGURE_SIZE}
          weight={FIGURE_WEIGHT}
          animated={running}
          mirrored={step.second}
        />
        <h1 className="wn-st-name">
          <span>{step.stretch.name}</span>
        </h1>
        <p className="wn-st-side">{step.side}</p>

        <p className="wn-st-phase">{phaseText}</p>
        <p
          className={`wn-st-clock${prep ? ' is-prep' : ''}`}
          role="timer"
          aria-label={`Noch ${seconds} Sekunden`}
        >
          {shortClock(seconds)}
        </p>

        <div className="wn-wk-tips wn-st-tips">
          <ul>
            {step.stretch.tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>
        <p className="wn-detail wn-st-after">{afterText}</p>

        {/* Für Vorlese-Funktionen: sagt bei jedem Wechsel an, was jetzt kommt. */}
        <p className="wn-st-live" role="status">
          {step.stretch.name}
          {step.side ? `, ${step.side}` : ''}. {prep ? 'Bereit machen.' : `${step.seconds} Sekunden dehnen.`}
        </p>
      </div>

      <footer className="wn-st-foot">
        <button type="button" className="wn-primary" onClick={running ? pause : resume}>
          {running ? 'Pausieren' : 'Weiter dehnen'}
        </button>
        <div className="wn-st-more">
          <button type="button" className="wn-quiet" onClick={skip}>
            Überspringen
          </button>
          <button type="button" className="wn-quiet" onClick={askEnd} aria-haspopup="dialog">
            Dehnen beenden
          </button>
        </div>
      </footer>

      {asking && (
        <Dialog sheet title="Dehnen beenden?" onClose={keepGoing}>
          <p>Die angefangene Runde wird nicht gespeichert.</p>
          <div className="wn-dialog__actions">
            <button type="button" className="wn-primary" onClick={keepGoing}>
              Weiter dehnen
            </button>
            <button type="button" className="wn-quiet" onClick={onClose}>
              Dehnen beenden
            </button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
