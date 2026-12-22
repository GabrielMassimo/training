import { useEffect, useRef, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { lungeAt, lungeBody, lungeSteps, LUNGE_END, LUNGE_STILL_MS } from '../body/lunge'
import { createScene, loadModel, type Scene } from '../body/scene'
import modelUrl from '../body/koerper.bin?url'
import { clamp01 } from '../body/math'
import { reducedMotion } from '../motion'
import { StretchFigure } from '../StretchFigure'
import type { Step } from '../stretching'
import { useAwake } from '../useAwake'

/** Blick zu Beginn: schräg von vorn, auf die Seite, die gedehnt wird. In Grad */
const AROUND = 50
const ABOVE = 9
/** Schneller dreht sich die Figur nach dem Loslassen nicht weiter, in Grad je Millisekunde */
const MAX_SPIN = 0.3
/** So weit pendelt der Blick von selbst hin und her, bis jemand dreht */
const SWAY = 9
const SWAY_MS = 17000
/** Dauert ein Bild im Schnitt länger als so viele Millisekunden, wird gröber gezeichnet: erst ab dem einen, dann ab dem anderen Wert */
const SLOW_MS = [24, 40]
/** Über so viele Bilder wird gemessen, bevor sich etwas ändert */
const MEASURED = 45

/** Ohne 3D steht unter der gezeichneten Figur der wichtigste Hinweis: das Becken nach vorn schieben. */
const FAILED_PART = 3

interface Props {
  step: Step
  /** Beschriftung der Hauptaktion: Wohin es zurückgeht */
  action: string
  onClose: () => void
}

/**
 * Zeigt eine Dehnübung als 3D-Körper: erst der Weg in die Haltung, dann das Halten.
 * Mit dem Finger lässt sich die Figur drehen. Bisher gibt es das nur für den Hüftbeuger.
 */
export function Stretch3D({ step, action, onClose }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const still = reducedMotion()
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [playing, setPlaying] = useState(!still)
  const [part, setPart] = useState(() => lungeAt(still ? LUNGE_STILL_MS : 0).step)
  const [turned, setTurned] = useState(false)
  // Alles, was sich mit jedem Bild ändert, läuft an React vorbei.
  const now = useRef({
    ms: still ? LUNGE_STILL_MS : 0,
    playing: !still,
    sway: 0,
    around: step.second ? -AROUND : AROUND,
    above: ABOVE,
    spin: 0,
    held: false,
    turned: false,
    dirty: true,
  })

  useAwake(playing && state === 'ready')

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let scene: Scene | null = null
    let frame = 0
    let gone = false
    let last = 0
    // Wie schnell das Gerät zeichnet
    let count = 0
    let spent = 0
    let grade = 0

    const measure = (ms: number) => {
      // Lange Pausen zählen nicht: Da war die App nicht zu sehen.
      if (ms <= 0 || ms > 200) return
      count++
      spent += ms
      if (count < MEASURED) return
      if (grade < SLOW_MS.length && spent / count > SLOW_MS[grade] && scene?.coarser()) grade++
      count = 0
      spent = 0
    }

    const tick = (time: number) => {
      frame = requestAnimationFrame(tick)
      const n = now.current
      // Nach einer Unterbrechung nicht springen: höchstens ein Zehntel je Bild weiter.
      const passed = last === 0 ? 0 : Math.min(time - last, 100)
      if (last !== 0) measure(time - last)
      last = time
      if (n.playing) n.ms += passed
      if (!n.turned && n.playing) n.sway += passed
      if (!n.held && Math.abs(n.spin) > 0.002) {
        n.around += n.spin * passed
        n.spin *= Math.exp(-passed / 260)
        n.dirty = true
      }
      if (!n.playing && !n.dirty) return
      n.dirty = false
      const at = lungeAt(n.ms)
      setPart(at.step)
      const wide = element.clientWidth / Math.max(1, element.clientHeight)
      scene?.draw({
        body: lungeBody(at.way, at.breath),
        way: at.way,
        breath: at.breath,
        glow: at.glow,
        around: n.around + SWAY * Math.sin((n.sway / SWAY_MS) * 2 * Math.PI) * (step.second ? -1 : 1),
        above: n.above,
        target: [0.02, 0.6 - 0.05 * clamp01(at.way - 2), 0.08],
        distance: Math.max(3.35, 3.2 / wide),
        mirrored: step.second,
      })
    }

    const open = async () => {
      const model = await loadModel(modelUrl)
      if (gone) return
      scene = createScene(element, model, lungeBody(LUNGE_END, 0))
      if (!scene) throw new Error('Kein WebGL 2')
      setState('ready')
      cancelAnimationFrame(frame)
      last = 0
      count = spent = grade = 0
      now.current.dirty = true
      frame = requestAnimationFrame(tick)
    }
    const fail = (error: unknown) => {
      if (gone) return
      console.error(error)
      setPart(FAILED_PART)
      setState('failed')
    }
    open().catch(fail)

    // Nimmt das iPhone der App die Grafik weg (etwa im Hintergrund), wird alles neu aufgebaut.
    const lost = (event: Event) => {
      event.preventDefault()
      cancelAnimationFrame(frame)
      setState('loading')
    }
    const back = () => void open().catch(fail)
    const redraw = new ResizeObserver(() => {
      now.current.dirty = true
    })
    redraw.observe(element)
    element.addEventListener('webglcontextlost', lost)
    element.addEventListener('webglcontextrestored', back)
    return () => {
      gone = true
      cancelAnimationFrame(frame)
      redraw.disconnect()
      element.removeEventListener('webglcontextlost', lost)
      element.removeEventListener('webglcontextrestored', back)
      scene?.dispose()
    }
  }, [step])

  const play = (on: boolean) => {
    now.current.playing = on
    setPlaying(on)
  }
  const again = () => {
    now.current.ms = 0
    now.current.dirty = true
    play(true)
  }

  // Drehen: waagerecht um die Figur herum, senkrecht von flach bis schräg oben
  const drag = useRef<{ id: number; x: number; y: number; t: number } | null>(null)
  const turnBy = (dx: number, dy: number) => {
    const n = now.current
    n.around -= dx
    n.above = Math.min(62, Math.max(2, n.above + dy))
    n.dirty = true
    n.turned = true
    if (!turned) setTurned(true)
  }

  const texts = lungeSteps(step.second)

  return (
    <main className="wn wn-3d">
      <button type="button" className="wn-back" onClick={onClose}>
        <ChevronLeft size={24} strokeWidth={1.5} aria-hidden="true" />
        Dehnen
      </button>
      <h1 className="wn-3d-name">{step.stretch.name}</h1>
      <p className="wn-detail">{step.side}</p>

      <div className="wn-3d-stage">
        {state === 'failed' ? (
          <div className="wn-3d-plain">
            <StretchFigure id={step.stretch.id} running={playing} second={step.second} />
            <p className="wn-detail">Dieses Gerät kann die 3D-Ansicht nicht zeigen.</p>
          </div>
        ) : (
          <>
            <canvas
              ref={canvas}
              className={state === 'ready' ? 'is-ready' : undefined}
              role="img"
              tabIndex={0}
              aria-label={`3D-Figur zur Übung ${step.stretch.name}. Mit den Pfeiltasten drehen.`}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp }
                now.current.held = true
                now.current.spin = 0
              }}
              onPointerMove={(e) => {
                const d = drag.current
                if (!d || d.id !== e.pointerId) return
                const dx = (e.clientX - d.x) * 0.45
                turnBy(dx, (e.clientY - d.y) * 0.28)
                const spin = -dx / Math.max(8, e.timeStamp - d.t)
                now.current.spin = Math.max(-MAX_SPIN, Math.min(MAX_SPIN, spin))
                drag.current = { id: d.id, x: e.clientX, y: e.clientY, t: e.timeStamp }
              }}
              onPointerUp={(e) => {
                // Wer vor dem Loslassen stehen bleibt, will die Figur genau so lassen.
                if (drag.current && e.timeStamp - drag.current.t > 80) now.current.spin = 0
                drag.current = null
                now.current.held = false
              }}
              onPointerCancel={() => {
                drag.current = null
                now.current.held = false
                now.current.spin = 0
              }}
              onKeyDown={(e) => {
                const move = { ArrowLeft: [12, 0], ArrowRight: [-12, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[e.key]
                if (!move) return
                e.preventDefault()
                turnBy(move[0], move[1])
              }}
            />
            <p className={`wn-3d-hint${turned || state !== 'ready' ? ' is-gone' : ''}`} aria-hidden="true">
              Zum Drehen wischen
            </p>
            {state === 'loading' && <p className="wn-3d-wait wn-detail">Wird geladen …</p>}
          </>
        )}
      </div>

      <p className="wn-3d-text">{texts[part]}</p>

      <footer className="wn-st-foot">
        <button type="button" className="wn-primary" onClick={onClose}>
          {action}
        </button>
        {state !== 'failed' && (
          <div className="wn-st-more">
            <button type="button" className="wn-quiet" onClick={again}>
              Noch einmal zeigen
            </button>
            <button type="button" className="wn-quiet" onClick={() => play(!playing)}>
              {playing ? 'Anhalten' : 'Abspielen'}
            </button>
          </div>
        )}
      </footer>
    </main>
  )
}
