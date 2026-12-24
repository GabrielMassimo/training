import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Enso } from './Enso'
import { DrawnCheck } from './motion'
import { playTone, releaseTone, soundContext, unlockTone } from './tone'
import { useAwake } from './useAwake'

/*
 * Pausenuhr zwischen zwei Sätzen. Sie beginnt mit „Satz fertig", ist freiwillig und hält nichts auf.
 * Wie jede Uhr der App rechnet sie aus Zeitpunkten. Die laufende Pause steht im localStorage und
 * überlebt damit ein Schließen der App. Die gewählte Länge merkt sich das Gerät für die nächste Pause.
 */

export interface Rest {
  sessionId: string
  exerciseId: string
  /** Nach dem wievielten Satz dieser Übung die Pause begonnen hat */
  set: number
  startedAt: number
  endsAt: number
}

const RUNNING = 'pause-laufend'
const LENGTH = 'pause-laenge'

/** Länge der ersten Pause, in Sekunden. Danach gilt die zuletzt eingestellte. */
const FIRST_SECONDS = 90
/** So viele Sekunden mehr oder weniger bringt ein Tipp */
const SHIFT_SECONDS = 15
const MIN_SECONDS = 15
const MAX_SECONDS = 600
/** So lange bleibt „Pause vorbei" stehen */
const OVER_MS = 9000

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Dann gilt die Pause nur, solange die App offen ist.
  }
}

function lastLength(): number {
  const seconds = Number(read(LENGTH))
  return seconds >= MIN_SECONDS && seconds <= MAX_SECONDS ? seconds : FIRST_SECONDS
}

/** Die Pause, die in diesem Training gerade läuft. Eine längst vergangene zählt nicht mehr. */
function running(sessionId: string): Rest | null {
  try {
    const rest = JSON.parse(read(RUNNING) ?? 'null') as Rest | null
    if (!rest || rest.sessionId !== sessionId || !(rest.endsAt > Date.now())) return null
    return rest
  } catch {
    return null
  }
}

/** Die Pausenuhr eines Trainings. `start` direkt in einem Tipp aufrufen, sonst bleibt das iPhone still. */
export function useRest(sessionId: string) {
  const [rest, setRest] = useState(() => running(sessionId))
  /** Die Pause davor, falls sich der letzte Satz als Versehen herausstellt */
  const before = useRef<Rest | null>(null)

  const keep = (next: Rest | null) => {
    write(RUNNING, next ? JSON.stringify(next) : null)
    setRest(next)
  }

  const start = (exerciseId: string, set: number) => {
    unlockTone()
    const now = Date.now()
    before.current = rest
    keep({ sessionId, exerciseId, set, startedAt: now, endsAt: now + lastLength() * 1000 })
  }

  /** Verlängert oder verkürzt die Pause. Die neue Länge gilt auch für die nächste. */
  const shift = (seconds: number) => {
    if (!rest) return
    unlockTone()
    const length = Math.round((rest.endsAt - rest.startedAt) / 1000) + seconds
    const next = Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, length))
    write(LENGTH, String(next))
    keep({ ...rest, endsAt: rest.startedAt + next * 1000 })
  }

  const stop = () => {
    keep(null)
    releaseTone()
  }

  /** Dieser Satz ist zurückgenommen: Es gilt wieder die Pause davor, falls sie noch läuft. */
  const undo = (exerciseId: string, set: number) => {
    if (rest?.exerciseId !== exerciseId || rest.set !== set) return
    const last = before.current
    before.current = null
    if (last && last.endsAt > Date.now()) keep(last)
    else stop()
  }

  return { rest, start, shift, stop, undo }
}

/** Sekunden als 1:05 */
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

interface Props {
  rest: Rest
  onShift: (seconds: number) => void
  onStop: () => void
}

/** Die Leiste am unteren Rand: Der Pinselkreis schließt sich genau zum Ende der Pause. */
export function RestBar({ rest, onShift, onStop }: Props) {
  const ring = useRef<SVGCircleElement>(null)
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((rest.endsAt - Date.now()) / 1000)))
  const over = left <= 0
  // Der Zeitgeber liest von hier, damit er nicht bei jedem Neuzeichnen neu beginnt.
  const stop = useRef(onStop)
  stop.current = onStop

  useAwake(!over)

  useEffect(() => {
    let rang = false
    let woken = 0
    const tick = () => {
      const now = Date.now()
      const share = Math.min(1, (now - rest.startedAt) / (rest.endsAt - rest.startedAt))
      if (ring.current) ring.current.style.strokeDashoffset = String(1 - share)
      setLeft(Math.max(0, Math.ceil((rest.endsAt - now) / 1000)))
      if (now < rest.endsAt) {
        // Hat das iPhone den Ton angehalten (andere App, Sperre, Anruf), wird er geweckt, notfalls mehrmals.
        if (!document.hidden && now - woken > 1000 && !soundContext()) {
          woken = now
          unlockTone()
        }
        return
      }
      // Wer erst später zurückkommt, braucht keinen Ton mehr.
      if (!rang && now - rest.endsAt < 1500 && document.visibilityState === 'visible') playTone('rest')
      rang = true
      if (now - rest.endsAt > OVER_MS) stop.current()
    }
    tick()
    const id = window.setInterval(tick, 100)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [rest.startedAt, rest.endsAt])

  return (
    <section className={over ? 'wn-rest is-over' : 'wn-rest'} aria-label="Pausenuhr">
      <div className="wn-rest__ring">
        <Enso size={66} className="wn-rest__track" />
        <Enso size={66} reveal={ring} />
        <span className="wn-rest__time" role="timer" aria-label="Verbleibende Pause">
          {over ? <DrawnCheck size={26} /> : clock(left)}
        </span>
      </div>
      <div className="wn-rest__text">
        <p className="wn-label" role="status">
          {over ? 'Pause vorbei' : 'Pause'}
        </p>
        <p className="wn-detail">{over ? 'Nächster Satz' : `nach Satz ${rest.set}`}</p>
      </div>
      {!over && (
        <div className="wn-rest__shift">
          <button
            type="button"
            onClick={() => onShift(-SHIFT_SECONDS)}
            aria-label={`Pause ${SHIFT_SECONDS} Sekunden kürzer`}
          >
            −{SHIFT_SECONDS}
          </button>
          <button
            type="button"
            onClick={() => onShift(SHIFT_SECONDS)}
            aria-label={`Pause ${SHIFT_SECONDS} Sekunden länger`}
          >
            +{SHIFT_SECONDS}
          </button>
        </div>
      )}
      <button type="button" className="wn-icon" onClick={onStop} aria-label="Pause beenden">
        <X size={22} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </section>
  )
}
