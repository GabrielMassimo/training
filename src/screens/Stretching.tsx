import { useEffect, useRef, useState } from 'react'
import { saveStretchRound } from '../actions'
import { Dialog } from '../Dialog'
import { DoneMark } from '../Enso'
import { StretchFigure } from '../StretchFigure'
import { previewMs, type Clock } from '../body/motion'
import { momentOf, motionOf, repeats, StretchStage } from '../StretchStage'
import { formatClock, formatLongDate } from '../format'
import { Digits } from '../motion'
import { poseOf } from '../poses'
import { stretchFigureFor } from '../stretchFigures'
import { MIN_ROUND_SECONDS, type Step, type StretchPlan } from '../stretching'
import { playTone, unlockTone } from '../tone'
import { TreeBand } from '../TreeBand'
import { useAwake } from '../useAwake'
import { useDaytime } from '../daytime'

/** prep = Zeit zum Einrichten, hold = es wird gedehnt */
type Phase = 'prep' | 'hold'

/**
 * Der Stand der Runde. Die Zeit wird nie heruntergezählt, sondern immer aus dem Zeitpunkt
 * berechnet, an dem die Phase endet. So stimmt sie auch, wenn das iPhone kurz stockt.
 */
interface Run {
  /** Abschnitt der Runde (Platz in `steps`). Steht er dahinter, ist die Runde zu Ende. */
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

const phaseMs = (step: Step, phase: Phase) => (phase === 'prep' ? step.prep : step.seconds) * 1000

const stepMs = (step: Step) => phaseMs(step, 'prep') + phaseMs(step, 'hold')

/** Anfang eines Abschnitts: Erst wird eingerichtet. Nach dem letzten ist die Runde zu Ende. */
function begin(steps: Step[], index: number, held: number[], now: number): Run {
  if (index >= steps.length) return { index: steps.length, phase: 'prep', endsAt: null, left: 0, held }
  return { index, phase: 'prep', endsAt: now + phaseMs(steps[index], 'prep'), left: 0, held }
}

const remaining = (run: Run, now: number) =>
  run.endsAt === null ? run.left : Math.max(0, run.endsAt - now)

/** Wo die Uhr im laufenden Abschnitt steht. Danach richten sich Figur und Text. */
function clockOf(step: Step, run: Run, now: number): Clock {
  const all = phaseMs(step, run.phase)
  const passed = all - Math.min(all, remaining(run, now))
  if (run.phase === 'prep') return { prep: passed, hold: 0 }
  return { prep: phaseMs(step, 'prep'), hold: Math.max(1, passed) }
}

/** true = Es wurde lange genug gedehnt, die Runde zählt. */
const enough = (held: number[]) =>
  Math.floor(held.reduce((sum, ms) => sum + ms, 0) / 1000) >= MIN_ROUND_SECONDS

/** Sekunden als 0:45 oder 1:20 */
const shortClock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

interface Props {
  plan: StretchPlan
  onClose: () => void
}

/**
 * Die Dehnrunde mit Timer. Vor jedem Abschnitt bleibt kurz Zeit zum Einrichten, dann läuft
 * die Zeit und springt von selbst weiter. Gespeichert wird nur eine zu Ende gebrachte Runde.
 */
export function Stretching({ plan, onClose }: Props) {
  const { steps, stretches } = plan
  const [run, setRun] = useState<Run>(() =>
    begin(
      steps,
      0,
      steps.map(() => 0),
      Date.now(),
    ),
  )
  const [now, setNow] = useState(() => Date.now())
  const [asking, setAsking] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  // Punkte für den Baum. null = die Runde ist noch nicht gespeichert
  const [earned, setEarned] = useState<number | null>(null)
  const daytime = useDaytime()
  // Der gültige Stand. Jede Änderung rechnet von hier aus, nicht vom Stand auf dem Bildschirm.
  const current = useRef(run)
  const resumeAfterAsk = useRef(false)
  // Wird die Übung noch einmal gezeigt: der Text dazu, sonst null. Und wie oft sie gezeigt wurde
  const [part, setPart] = useState<number | null>(null)
  const [again, setAgain] = useState(0)
  // true = Das Gerät kann die 3D-Figur nicht zeigen, dann steht dort die gezeichnete.
  const [flat, setFlat] = useState(false)
  const saved = useRef(false)

  const change = (next: Run) => {
    if (next.index !== current.current.index) setPart(null)
    current.current = next
    setRun(next)
    setNow(Date.now())
  }

  const finished = run.index >= steps.length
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
        change({ ...r, phase: 'hold', endsAt: t + phaseMs(steps[r.index], 'hold') })
      } else {
        const held = r.held.map((ms, i) => (i === r.index ? phaseMs(steps[i], 'hold') : ms))
        const next = begin(steps, r.index + 1, held, t)
        playTone(next.index >= steps.length && enough(held) ? 'done' : 'end')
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
    if (r.endsAt !== null || r.index >= steps.length) return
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
    saveStretchRound(totalSeconds, plan.id).then(setEarned, (error) => {
      console.error(error)
      setSaveFailed(true)
    })
  }, [finished])

  const skip = () => {
    const r = current.current
    if (r.index >= steps.length) return
    unlockTone()
    const t = Date.now()
    // Was von diesem Abschnitt schon gedehnt ist, zählt mit.
    const done = r.phase === 'hold' ? phaseMs(steps[r.index], 'hold') - remaining(r, t) : 0
    const held = r.held.map((ms, i) => (i === r.index ? done : ms))
    const next = begin(steps, r.index + 1, held, t)
    if (next.index >= steps.length && enough(held)) playTone('done')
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
    const rows = stretches.map((stretch) => {
      const ms = steps.reduce((sum, s, i) => (s.stretch === stretch ? sum + run.held[i] : sum), 0)
      return { id: stretch.id, name: stretch.name, seconds: Math.floor(ms / 1000) }
    })
    return (
      <main className="wn wn-summary">
        <header className="wn-sum-head">
          <DoneMark />
          <p className="wn-detail">{plan.name} · {formatLongDate(now)}</p>
          <h1>Geschafft</h1>
          <p className="wn-sum-clock">{formatClock(total)}</p>
          <p className="wn-detail">Dehnzeit</p>
        </header>

        {!saveFailed && <TreeBand daytime={daytime} gained={earned === null ? null : { points: earned, blooms: 0 }} />}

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

  const step = steps[run.index]
  const after = steps[run.index + 1]
  const leftMs = remaining(run, now)
  const seconds = Math.ceil(leftMs / 1000)
  const prep = run.phase === 'prep'

  // Wie weit die ganze Runde ist, mit Einrichten.
  const totalMs = steps.reduce((sum, one) => sum + stepMs(one), 0)
  const before = steps.slice(0, run.index).reduce((sum, one) => sum + stepMs(one), 0)
  const elapsed = before + (prep ? phaseMs(step, 'prep') : stepMs(step)) - leftMs
  // Aufgerundet wie in der Auswahl (`minutes`), am Ende bleibt es bei 1.
  const restMinutes = Math.max(1, Math.ceil((totalMs - elapsed) / 60000))

  // Der Text hängt nur an der Uhr. So stimmt er auch, wenn die Figur noch lädt.
  const motion = motionOf(step)
  const clock = clockOf(step, run, now)
  const texts = motion.texts(step.second)
  const text = texts[part ?? momentOf(step, clock).part]
  const showing = prep && step.preview && !flat && clock.prep < previewMs(motion)

  const phaseText = !running ? 'Pause' : showing ? 'So geht’s' : prep ? 'Bereit machen' : 'Dehnen'
  const afterText = !after
    ? 'Letzte Übung'
    : after.stretch === step.stretch
      ? 'Danach: andere Seite'
      : `Danach: ${after.stretch.name}`

  // Erst wenn die Figur in der Dehnung ist, gibt es etwas noch einmal zu zeigen.
  const repeatable = !flat && !repeats(step)
  const canRepeat = clock.hold > motion.settled

  return (
    <main className="wn wn-stretch">
      <header className="wn-st-head">
        <div>
          <p className="wn-wk-plan">{plan.name}</p>
          <p className="wn-detail">
            Übung {step.number} von {stretches.length}
          </p>
        </div>
        <p className="wn-detail">Noch {restMinutes} Min.</p>
        <div className="wn-wk-progress" aria-hidden="true">
          <span style={{ transform: `scaleX(${Math.min(1, elapsed / totalMs)})` }} />
        </div>
      </header>

      <div className="wn-st-body wn-st-show">
        {flat ? (
          // Mit jedem Abschnitt neu: Die Figur beginnt wieder in der lockeren Haltung.
          stretchFigureFor(step.stretch.id) ? (
            <StretchFigure key={run.index} id={step.stretch.id} running={running} second={step.second} />
          ) : (
            <img
              className="wn-st-sketch"
              src={poseOf(step.stretch.id)}
              alt=""
              style={step.second ? { transform: 'scaleX(-1)' } : undefined}
            />
          )
        ) : (
          <StretchStage
            steps={steps}
            index={run.index}
            running={running}
            clock={() => {
              const r = current.current
              return clockOf(steps[Math.min(r.index, steps.length - 1)], r, Date.now())
            }}
            again={again}
            onPart={setPart}
            onFail={() => setFlat(true)}
          />
        )}
        <div className="wn-st-feel">
          <p>Dehnt: {step.stretch.feel}</p>
          {repeatable && (
            <button
              type="button"
              className={canRepeat ? undefined : 'is-gone'}
              aria-label="Noch einmal zeigen"
              onClick={() => setAgain(again + 1)}
            >
              Noch einmal
            </button>
          )}
        </div>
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
          <Digits text={shortClock(seconds)} />
        </p>

        {flat ? (
          <div className="wn-wk-tips wn-st-tips">
            <ul>
              {step.stretch.tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="wn-st-text">{text}</p>
        )}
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
