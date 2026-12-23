import { useEffect, useRef, useState } from 'react'
import { MOTIONS } from './body/motions'
import { momentAt, preview, previewAllMs, type Clock, type Moment, type Motion } from './body/motion'
import { createScene, loadMesh, loadPoses, type Mesh, type Poses, type Scene } from './body/scene'
import meshUrl from './body/koerper.bin?url'
import { reducedMotion } from './motion'
import type { Step } from './stretching'

const POSE_URLS = import.meta.glob<string>('./body/haltung-*.bin', { query: '?url', import: 'default', eager: true })

/** Schneller dreht sich die Figur nach dem Loslassen nicht weiter, in Grad je Millisekunde */
const MAX_SPIN = 0.3
/** So weit pendelt der Blick von selbst hin und her, bis jemand dreht */
const SWAY = 9
const SWAY_MS = 17000
/**
 * Dauert ein Bild im Schnitt länger als so viele Millisekunden, wird gröber gezeichnet: erst ab dem einen, dann ab
 * dem anderen Wert. Im Stromsparmodus kommen von selbst nur 30 Bilder je Sekunde (33 ms), das heißt nicht, dass das
 * Gerät zu langsam ist.
 */
const SLOW_MS = [38, 50]
/** Über so viele Bilder wird gemessen, bevor sich etwas ändert */
const MEASURED = 45
/** Wechsel zur nächsten Übung: So schnell verschwindet die eine Figur und erscheint die andere. */
const FADE_OUT_MS = 180
const FADE_IN_MS = 320
/** So viel Zeit liegt beim Vorausladen zwischen zwei Übungen, damit die Bewegung nicht stockt. */
const LOAD_GAP_MS = 700

const nameOf = (step: Step) => step.stretch.id.replace('dehnen-', '')
export const motionOf = (step: Step): Motion => MOTIONS[nameOf(step)]

/** Wo die Übung nach der Uhr der Runde steht: Haltung der Figur und Text dazu */
export const momentOf = (step: Step, clock: Clock): Moment =>
  momentAt(motionOf(step), clock, step.prep * 1000, step.preview)

/** true = Noch einmal zeigen ist unnötig: Die Figur wiederholt sich von selbst oder soll sich nicht bewegen. */
export const repeats = (step: Step) => motionOf(step).still !== undefined || reducedMotion()

interface Props {
  /** Die Abschnitte der Runde */
  steps: Step[]
  /** Der Abschnitt, der gerade dran ist (Platz in `steps`) */
  index: number
  running: boolean
  /** Liest die Uhr der Runde. Die Figur folgt ihr, statt selbst Zeit zu zählen. */
  clock: () => Clock
  /** Zählt hoch, sobald die Übung noch einmal gezeigt werden soll */
  again: number
  /** Meldet beim nochmaligen Zeigen, welcher Text gerade gilt. null = der Text nach der Uhr */
  onPart: (part: number | null) => void
  /** Das Gerät kann die Figur nicht zeigen. */
  onFail: () => void
}

/**
 * Die Figur im Dehn-Bildschirm: ein 3D-Körper, der die Übung im Takt der Runde mitmacht. Beim
 * Einrichten führt er sie einmal ganz vor und geht dann in Stellung, mit dem Dehnen geht er in die
 * Dehnung. Hält die Uhr an, steht er still.
 * Mit dem Finger lässt er sich drehen. Die Leinwand bleibt für die ganze Runde dieselbe.
 */
export function StretchStage({ steps, index, running, clock, again, onPart, onFail }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const still = reducedMotion()
  const [ready, setReady] = useState(false)
  const [turned, setTurned] = useState(false)
  // Alles, was sich mit jedem Bild ändert, läuft an React vorbei.
  const now = useRef({
    /** Diese Übung soll zu sehen sein. */
    index,
    running,
    clock,
    /** Läuft gerade „Noch einmal zeigen": so viele Millisekunden davon sind um. null = nein */
    replay: null as number | null,
    sway: 0,
    around: 0,
    above: 0,
    spin: 0,
    held: false,
    turned: false,
    dirty: true,
  })
  now.current.index = index
  now.current.running = running
  now.current.clock = clock
  const tell = useRef({ onPart, onFail })
  tell.current = { onPart, onFail }

  useEffect(() => {
    now.current.dirty = true
  }, [index, running])

  useEffect(() => {
    if (again > 0) now.current.replay = 0
  }, [again])

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let scene: Scene | null = null
    let mesh: Mesh | null = null
    let frame = 0
    let gone = false
    let last = 0
    // Die Übung, auf die die Szene eingestellt ist, und wie deutlich sie zu sehen ist
    let shown = -1
    let fade = 0
    let part: number | null = null
    // Wie schnell das Gerät zeichnet
    let count = 0
    let spent = 0
    let grade = 0

    const loaded = new Map<string, Poses>()
    const asked = new Map<string, Promise<void>>()
    const want = (i: number) => {
      const name = nameOf(steps[i])
      let load = asked.get(name)
      if (!load) {
        load = loadPoses(POSE_URLS[`./body/haltung-${name}.bin`]).then((poses) => {
          loaded.set(name, poses)
        }, fail)
        asked.set(name, load)
      }
      return load
    }
    /** Lädt nach und nach auch die übrigen Übungen, damit beim Überspringen nichts wartet. */
    const loadRest = async () => {
      for (let i = 0; i < steps.length && !gone; i++) {
        if (asked.has(nameOf(steps[i]))) continue
        await new Promise((done) => setTimeout(done, LOAD_GAP_MS))
        if (!gone) await want(i)
      }
    }

    const fail = (error: unknown) => {
      if (gone) return
      console.error(error)
      gone = true
      cancelAnimationFrame(frame)
      tell.current.onFail()
    }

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

    /** Wo die Figur jetzt steht: nach der Uhr, oder beim nochmaligen Zeigen nach eigener Zeit */
    const poseOf = (i: number): Moment => {
      const motion = motionOf(steps[i])
      const n = now.current
      const at = momentOf(steps[i], n.clock())
      if (still) {
        const way = motion.still?.[at.part] ?? motion.end
        return { way, breath: 0, glow: [way >= motion.end ? 1 : 0, way <= 0 ? 0.85 : 0], part: at.part }
      }
      if (n.replay !== null && n.replay >= previewAllMs(motion)) n.replay = null
      return n.replay === null ? at : preview(motion, n.replay, at)
    }

    const show = (i: number) => {
      const n = now.current
      const step = steps[i]
      const poses = loaded.get(nameOf(step))
      if (!scene || !poses) return false
      if (shown < 0 || nameOf(steps[shown]) !== nameOf(step)) scene.use(motionOf(step), poses)
      const { around, above } = motionOf(step).view
      shown = i
      n.around = step.second ? -around : around
      n.above = above
      n.sway = n.spin = 0
      n.turned = false
      n.replay = null
      return true
    }

    const tick = (time: number) => {
      if (gone) return
      frame = requestAnimationFrame(tick)
      const n = now.current
      // Nach einer Unterbrechung nicht springen: höchstens ein Zehntel je Bild weiter.
      const passed = last === 0 ? 0 : Math.min(time - last, 100)
      if (last !== 0) measure(time - last)
      last = time

      if (shown !== n.index) {
        // Die alte Figur bleibt stehen, bis sie verschwunden ist, und macht dann der neuen Platz.
        void want(n.index)
        fade = shown < 0 || still ? 0 : Math.max(0, fade - passed / FADE_OUT_MS)
        element.style.opacity = String(fade)
        if (fade > 0 || !show(n.index)) return
        n.dirty = true
      }
      if (fade < 1) {
        fade = still ? 1 : Math.min(1, fade + passed / FADE_IN_MS)
        element.style.opacity = String(fade)
      }

      const moving = n.running || n.replay !== null
      if (n.replay !== null) n.replay += passed
      if (!n.turned && moving && !still) n.sway += passed
      if (!n.held && Math.abs(n.spin) > 0.002) {
        n.around += n.spin * passed
        n.spin *= Math.exp(-passed / 260)
        n.dirty = true
      }
      if (!moving && !n.dirty) return
      n.dirty = false
      const at = poseOf(shown)
      const told = n.replay === null ? null : at.part
      if (told !== part) {
        part = told
        tell.current.onPart(part)
      }
      const motion = motionOf(steps[shown])
      const { target, wide, high } = motion.view
      const second = steps[shown].second
      const shape = element.clientWidth / Math.max(1, element.clientHeight)
      scene?.draw({
        body: motion.body(at.way, at.breath),
        way: at.way,
        breath: at.breath,
        glow: at.glow,
        around: n.around + SWAY * Math.sin((n.sway / SWAY_MS) * 2 * Math.PI) * (second ? -1 : 1),
        above: n.above,
        target,
        // So weit weg, dass die Figur in Höhe und Breite ins Bild passt
        distance: Math.max(high, wide / shape) / 0.4617,
        mirrored: second,
      })
    }

    // Nur der jüngste Aufbau gilt. Nimmt das iPhone der App mittendrin die Grafik weg, beginnt ein neuer.
    let round = 0
    const open = async () => {
      const mine = ++round
      const wanted = () => !gone && mine === round
      void want(now.current.index)
      mesh ??= await loadMesh(meshUrl)
      if (!wanted()) return
      const made = await createScene(element, mesh, wanted)
      if (!wanted()) return made?.dispose()
      if (!made) throw new Error('Kein WebGL 2')
      scene = made
      setReady(true)
      cancelAnimationFrame(frame)
      shown = -1
      last = count = spent = grade = fade = 0
      now.current.dirty = true
      frame = requestAnimationFrame(tick)
      await want(now.current.index)
      void loadRest()
    }
    open().catch(fail)

    // Nimmt das iPhone der App die Grafik weg (etwa im Hintergrund), wird alles neu aufgebaut.
    const lost = (event: Event) => {
      event.preventDefault()
      cancelAnimationFrame(frame)
      round++
      scene = null
      element.style.opacity = '0'
      setReady(false)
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
  }, [])

  // Drehen: waagerecht um die Figur herum, senkrecht von flach bis schräg oben
  const drag = useRef<{ id: number; x: number; y: number; t: number } | null>(null)
  const turnBy = (dx: number, dy: number) => {
    const n = now.current
    // Der Blick bleibt, wo ihn das Pendeln gerade hatte.
    n.around -= dx
    n.above = Math.min(62, Math.max(2, n.above + dy))
    n.dirty = true
    n.turned = true
    if (!turned) setTurned(true)
  }

  return (
    <div className="wn-st-stage">
      <canvas
        ref={canvas}
        role="img"
        tabIndex={0}
        aria-label={`Figur zur Übung ${steps[index].stretch.name}. Mit den Pfeiltasten drehen.`}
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
      <p className={`wn-st-turn${ready && index === 0 && !turned ? '' : ' is-gone'}`} aria-hidden="true">
        Zum Drehen wischen
      </p>
    </div>
  )
}
