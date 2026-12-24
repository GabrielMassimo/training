import { useEffect, useRef } from 'react'
import { clamp01, unit, type Vec } from './body/math'
import type { Daytime } from './breathing'
import { reducedMotion } from './motion'
import { growTree, viewOf, type Size, type Tree } from './tree/grow'
import { dice } from './tree/plan'
import { createScene, MOST_LOOSE, type Loose, type Scene, type Season } from './tree/scene'
import { stageName } from './tree/stages'

/** Schneller dreht sich der Baum nach dem Loslassen nicht weiter, in Grad je Millisekunde */
const MAX_SPIN = 0.3
/** So weit pendelt der Blick von selbst hin und her, bis jemand dreht */
const SWAY = 8
const SWAY_MS = 26000
/**
 * Dauert ein Bild im Schnitt länger als so viele Millisekunden, wird gröber gezeichnet: erst ab dem einen, dann ab
 * dem anderen Wert. Im Stromsparmodus kommen von selbst nur 30 Bilder je Sekunde (33 ms), das heißt nicht, dass das
 * Gerät zu langsam ist.
 */
const SLOW_MS = [38, 50]
/** Über so viele Bilder wird gemessen, bevor sich etwas ändert */
const MEASURED = 45
/** Weht nur der Wind, genügen etwa 30 Bilder in der Sekunde. Das spart Akku. */
const CALM_MS = 30

/** Das Wachsen, in Millisekunden: Baum streckt sich, Blätter gehen auf, danach die Blüte. Die Teile überlappen. */
const STRETCH_MS = 2600
const LEAVES: [number, number] = [350, 2350]
const BLOOM: [number, number] = [2000, 3500]
/** So lange braucht die Kamera hin zum neuen Trieb und wieder zurück. */
const LEAN_IN = 1100
const LEAN_OUT = 2600
/** Zeigt der neue Trieb weiter als so viele Grad zur Seite, dreht sich der Baum, sonst sähe man ihn nicht wachsen. */
const ASIDE = 70
/** Ein Finger dreht erst, wenn er so viele Punkte zur Seite gewischt hat. Bis dahin könnte er auch die Seite scrollen wollen. */
const SIDEWAYS = 6
/** So lange wechselt das Licht, wenn sich die Tageszeit ändert. So lange blendet auch das Bild der Terrasse (src/Terrace.tsx). */
const DUSK_MS = 1600
/** So lange bleibt ein Blatt in der Luft. */
const FALL_MS = 7000

/** Die Jahreszeit im Baum, je Monat von Januar bis Dezember */
const SEASONS: Season[] = [
  { snow: 1, fresh: 0, copper: 0, sparks: 0 },
  { snow: 0.7, fresh: 0, copper: 0, sparks: 0 },
  { snow: 0, fresh: 0.7, copper: 0, sparks: 0 },
  { snow: 0, fresh: 1, copper: 0, sparks: 0 },
  { snow: 0, fresh: 0.7, copper: 0, sparks: 0 },
  { snow: 0, fresh: 0.15, copper: 0, sparks: 0.6 },
  { snow: 0, fresh: 0, copper: 0, sparks: 1 },
  { snow: 0, fresh: 0, copper: 0, sparks: 0.7 },
  { snow: 0, fresh: 0, copper: 0.18, sparks: 0 },
  { snow: 0, fresh: 0, copper: 0.55, sparks: 0 },
  { snow: 0, fresh: 0, copper: 0.85, sparks: 0 },
  { snow: 0.85, fresh: 0, copper: 0, sparks: 0 },
]

const ease = (from: number, to: number, x: number) => {
  const t = clamp01((x - from) / (to - from))
  return t * t * t * (t * (t * 6 - 15) + 10)
}

/** Wie weit sich der Trieb gestreckt hat: Er schiebt sich schnell heraus und kommt dann ganz langsam zur Ruhe. */
const stretched = (ms: number) => {
  const t = Math.max(0, ms) / 290
  return ms >= STRETCH_MS ? 1 : 1 - (1 + t) * Math.exp(-t)
}

/** So weit muss sich der Baum drehen, damit man eine Stelle auf dieser Seite sieht, in Grad */
function turnTo([x, , z]: Vec) {
  const side = (Math.atan2(x, z) * 180) / Math.PI
  return Math.sign(side) * Math.min(80, Math.max(0, Math.abs(side) - ASIDE)) * Math.min(1, Math.hypot(x, z) * 1.6)
}

/** Etwas, das sich vom Baum gelöst hat */
interface Falling {
  kind: Loose['kind']
  from: Vec
  size: number
  seed: number
  /** Seit so vielen Millisekunden unterwegs */
  since: number
  /** So weit weht es insgesamt zur Seite. */
  far: number
}

/** Wo ein fallendes Blatt gerade ist: Es schaukelt hin und her und dreht sich dabei. */
function flightOf(f: Falling, floor: number): Loose {
  const t = clamp01(f.since / FALL_MS)
  const swing = f.since / 620 + f.seed * 6
  const wide = f.size * 1.6 * Math.min(1, t * 4)
  const sink = t * t * 0.35 + t * 0.65
  return {
    kind: f.kind,
    at: [
      f.from[0] + f.far * t + Math.sin(swing) * wide,
      f.from[1] + (floor - f.from[1]) * sink + Math.cos(swing * 2) * wide * 0.22,
      f.from[2] + 0.12 * t + Math.cos(swing * 0.7) * wide * 0.6,
    ],
    size: f.size * Math.min(1, t * 12) * ease(1, 0.9, t),
    axis: unit([Math.cos(swing * 0.5 + f.seed), 0.25 * Math.sin(swing), Math.sin(swing * 0.5 + f.seed)]),
    face: unit([Math.sin(swing) * 0.7, 0.8, 0.5 + Math.cos(swing) * 0.3]),
  }
}

export interface TreeStageProps {
  /** Wie viele Triebe er hat. 2,5 heißt: Der dritte ist halb ausgewachsen. */
  shoots: number
  /** Wie viele Blüten er trägt */
  blooms: number
  /** Sein Stand davor: Von dort wächst er vor den Augen auf den heutigen. */
  from?: Size
  /** Pause vor dem Wachsen in Millisekunden */
  startDelay?: number
  /** Das Licht, in dem er steht. Seine Farben dazu stehen in src/walnut.css (`.wn-ter-tree`). */
  daytime?: Daytime
  /** Monat für die Jahreszeit, 1 bis 12. Ohne Angabe der heutige */
  month?: number
  /** Das Gerät kann den Baum nicht zeigen. */
  onFail?: () => void
  className?: string
}

function describe(shoots: number, blooms: number) {
  if (shoots === 0) return 'Dein Baum: noch ein Keim. Er wächst mit Training, Dehnen und Atmen.'
  const bloom = blooms === 0 ? '' : blooms === 1 ? ' mit einer Blüte' : ` mit ${blooms} Blüten`
  return `Dein Baum: ${stageName(shoots)}${bloom}. Mit den Pfeiltasten drehen.`
}

/**
 * Der Baum, der mit den Punkten wächst: ein Bonsai in einer flachen Schale, gezeichnet wie ein
 * Holzschnitt. Er füllt seinen Rahmen, lässt
 * sich mit dem Finger drehen und wiegt sich kaum merklich im Wind.
 */
export function TreeStage({ shoots, blooms, from, startDelay = 0, daytime = 'day', month, onFail, className }: TreeStageProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const still = reducedMotion()
  const season = SEASONS[((month ?? new Date().getMonth() + 1) - 1 + 12) % 12]
  const grows = from !== undefined && !still && (from.shoots < shoots || from.blooms < blooms)
  const newBlooms = grows ? Math.max(0, blooms - from.blooms) : 0
  const shootsBefore = grows ? from.shoots : shoots
  // Alles, was sich mit jedem Bild ändert, läuft an React vorbei.
  const now = useRef({
    around: 0,
    above: 0,
    spin: 0,
    sway: 0,
    held: false,
    turned: false,
    dirty: true,
    /** Neuer Stand, der noch in die Szene muss */
    tree: null as Tree | null,
    /** So viele Millisekunden wechselt das Licht schon. */
    dusk: DUSK_MS,
    /** So viele Millisekunden wächst der Baum schon. Negativ = Pause davor, null = ausgewachsen */
    growing: null as number | null,
  })
  const fail = useRef(onFail)
  fail.current = onFail
  const scene = useRef<Scene | null>(null)
  const seasonNow = useRef(season)
  seasonNow.current = season
  const daytimeNow = useRef(daytime)
  daytimeNow.current = daytime

  useEffect(() => {
    const n = now.current
    const before = grows ? { shoots: shootsBefore, blooms: blooms - newBlooms } : undefined
    n.tree = growTree({ shoots, blooms }, before)
    n.growing = before ? -startDelay : null
    n.dirty = true
    // `startDelay` gilt nur für den Anfang und löst selbst nichts aus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shoots, blooms, grows, shootsBefore, newBlooms])

  useEffect(() => {
    scene.current?.season(season)
    now.current.dirty = true
  }, [season])

  useEffect(() => {
    if (!scene.current) return
    scene.current.relight(daytime)
    now.current.dusk = still ? DUSK_MS : 0
    now.current.dirty = true
  }, [daytime, still])

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let frame = 0
    let gone = false
    let seen = false
    let last = 0
    let drawnAt = 0
    let seconds = 0
    // Wie schnell das Gerät zeichnet
    let count = 0
    let spent = 0
    let grade = 0
    // Was gerade durch die Luft schwebt und wann das nächste Blatt fällt
    let tree: Tree | null = null
    let falling: Falling[] = []
    let next = 9000
    let fallen = 0
    let petalsOut = false

    const stop = (error: unknown) => {
      if (gone) return
      console.error(error)
      gone = true
      cancelAnimationFrame(frame)
      fail.current?.()
    }

    const measure = (ms: number) => {
      // Lange Pausen zählen nicht: Da war die App nicht zu sehen.
      if (ms <= 0 || ms > 200) return
      count++
      spent += ms
      if (count < MEASURED) return
      if (grade < SLOW_MS.length && spent / count > SLOW_MS[grade] && scene.current?.coarser()) grade++
      count = 0
      spent = 0
    }

    /** Löst ein Blatt oder ein Blütenblatt von irgendwo außen am Baum */
    const letGo = (of: Tree) => {
      fallen++
      const { leafSpot, bloomSpot } = of.form
      const petal = of.blooms > 0 && dice(fallen, 91) < 0.4
      const spots = petal ? bloomSpot : leafSpot
      // Hinter den Blüten stehen noch die Knospen, von denen fällt nichts.
      const at = Math.floor(dice(fallen, 92) * (petal ? of.blooms : spots.length / 4)) * 4
      if (spots[at + 3] < 0.01) return
      falling.push({
        kind: petal ? 'petal' : 'leaf',
        from: [spots[at], spots[at + 1], spots[at + 2] + 0.03],
        size: spots[at + 3] * (petal ? 0.6 : 0.9),
        seed: dice(fallen, 93),
        since: 0,
        far: 0.1 + 0.22 * dice(fallen, 94),
      })
    }

    const tick = (time: number) => {
      frame = 0
      if (gone || !seen || document.visibilityState === 'hidden') {
        last = 0
        return
      }
      frame = requestAnimationFrame(tick)
      const n = now.current
      // Nach einer Unterbrechung nicht springen: höchstens ein Zehntel je Bild weiter.
      const passed = last === 0 ? 0 : Math.min(time - last, 100)
      if (last !== 0) measure(time - last)
      last = time

      if (n.tree) {
        tree = n.tree
        n.tree = null
        falling = []
        petalsOut = false
        try {
          scene.current?.plant(tree)
        } catch (error) {
          stop(error)
          return
        }
        n.dirty = true
        element.style.opacity = '1'
      }
      if (!tree || !scene.current) return

      if (!n.held && Math.abs(n.spin) > 0.002) {
        n.around += n.spin * passed
        n.spin *= Math.exp(-passed / 380)
        n.dirty = true
      }
      const busy = n.held || Math.abs(n.spin) > 0.002 || n.growing !== null || n.dusk < DUSK_MS
      if (still && !n.dirty) return
      if (!busy && !n.dirty && time - drawnAt < CALM_MS) return
      const step = drawnAt === 0 ? 0 : Math.min(time - drawnAt, 100)
      drawnAt = time
      n.dirty = false
      if (!still) seconds += step / 1000
      n.dusk = Math.min(DUSK_MS, n.dusk + step)
      if (!n.turned && !still) n.sway += step

      // Das Wachsen
      let grown = 1
      let leaves = 1
      let opened = 1
      let lean = 0
      let weight = 0
      let focus: Vec | null = null
      let toward = 0
      let breeze = 1
      let shine = 0
      if (n.growing !== null) {
        n.growing += step
        const t = n.growing
        const bloomed = newBlooms > 0
        const end = bloomed ? BLOOM[1] + 500 : LEAVES[1] + 300
        grown = stretched(t)
        // Mit dem Wachsen geht ein Hauch durch das Laub.
        breeze = 1 + 1.6 * ease(-400, 500, t) * (1 - ease(1800, end + LEAN_OUT, t))
        leaves = clamp01((t - LEAVES[0]) / (LEAVES[1] - LEAVES[0]))
        opened = bloomed ? clamp01((t - BLOOM[0]) / (BLOOM[1] - BLOOM[0])) : 1
        lean = ease(-500, LEAN_IN - 500, t) * (1 - ease(end, end + LEAN_OUT, t))
        shine = 1 - ease(end, end + LEAN_OUT, t)
        const pull = Math.max(0, t - LEAVES[0]) / 1000
        weight = 0.022 * viewOf(tree.shoots) * Math.sin(pull * 5.2) * Math.exp(-pull * 1.7) * Math.min(1, pull * 3)
        focus = tree.newest
        toward = turnTo(tree.newestSide)
        if (bloomed && tree.bloom) {
          const to = ease(BLOOM[0] - 1200, BLOOM[0] + 900, t)
          toward += (turnTo(tree.bloomSide) - toward) * to
          focus = tree.newest.map((v, i) => v + (tree!.bloom![i] - v) * to) as Vec
          if (opened > 0.8 && !petalsOut) {
            petalsOut = true
            for (let i = 0; i < 7; i++)
              falling.push({
                kind: 'petal',
                from: tree.bloom.map((v, k) => v + (dice(i, 95 + k) - 0.5) * 0.05) as Vec,
                size: tree.form.bloomSpot[tree.blooms * 4 - 1] * (0.6 + 0.35 * dice(i, 98)),
                seed: dice(i, 99),
                since: -i * 230,
                far: (i % 2 === 0 ? 1 : -1) * (0.08 + 0.3 * dice(i, 100)),
              })
          }
        }
        // Der Baum steht am Anfang schon so, dass man die Stelle sieht. Danach dreht er sich nach vorn zurück.
        toward *= shine
        if (t > end + LEAN_OUT) n.growing = null
      } else if (!still && tree.shoots >= 3) {
        next -= step
        if (next < 0 && falling.length < MOST_LOOSE) {
          letGo(tree)
          next = 16000 + 16000 * dice(fallen, 96)
        }
      }
      for (const f of falling) f.since += step
      falling = falling.filter((f) => f.since < FALL_MS)

      scene.current.draw({
        around: n.around + toward + SWAY * Math.sin((n.sway / SWAY_MS) * 2 * Math.PI),
        above: 6 + 2 / (1 + tree.shoots / 14) + n.above,
        focus,
        lean,
        seconds,
        wind: still ? 0 : breeze,
        grown,
        leaves,
        blooms: opened,
        shine,
        dusk: ease(0, DUSK_MS, n.dusk),
        weight,
        loose: falling.filter((f) => f.since > 0).map((f) => flightOf(f, 0.02)),
      })
    }
    const wake = () => {
      if (frame === 0 && !gone && seen && scene.current) {
        last = 0
        frame = requestAnimationFrame(tick)
      }
    }

    // Nur der jüngste Aufbau gilt. Nimmt das iPhone der App mittendrin die Grafik weg, beginnt ein neuer.
    let round = 0
    let opening = false
    const open = async () => {
      if (opening) return
      opening = true
      const mine = ++round
      const wanted = () => !gone && mine === round
      const made = await createScene(element, wanted)
      if (!wanted()) return made?.dispose()
      opening = false
      if (!made) throw new Error('Kein WebGL 2')
      made.season(seasonNow.current)
      made.relight(daytimeNow.current)
      now.current.dusk = DUSK_MS
      scene.current = made
      if (!now.current.tree && tree) now.current.tree = tree
      count = spent = grade = 0
      wake()
    }

    // Aufgebaut wird erst, wenn das Feld zu sehen ist. Danach wird nur gezeichnet, solange es das bleibt.
    const watch = new IntersectionObserver((entries) => {
      seen = entries[entries.length - 1].isIntersecting
      if (!seen || gone) return
      if (scene.current) wake()
      else open().catch(stop)
    })
    watch.observe(element)
    const redraw = new ResizeObserver(() => {
      now.current.dirty = true
    })
    redraw.observe(element)

    // Nimmt das iPhone der App die Grafik weg (etwa im Hintergrund), wird alles neu aufgebaut.
    const lost = (event: Event) => {
      event.preventDefault()
      cancelAnimationFrame(frame)
      frame = 0
      round++
      opening = false
      scene.current = null
      element.style.opacity = '0'
    }
    const back = () => {
      if (!gone) open().catch(stop)
    }
    element.addEventListener('webglcontextlost', lost)
    element.addEventListener('webglcontextrestored', back)
    document.addEventListener('visibilitychange', wake)
    return () => {
      gone = true
      cancelAnimationFrame(frame)
      watch.disconnect()
      redraw.disconnect()
      element.removeEventListener('webglcontextlost', lost)
      element.removeEventListener('webglcontextrestored', back)
      document.removeEventListener('visibilitychange', wake)
      scene.current?.dispose()
      scene.current = null
      // Baut React das Feld gleich wieder auf, muss der Baum noch einmal hinein.
      if (tree && !now.current.tree) now.current.tree = tree
    }
    // Die neuen Blüten ändern sich nur zusammen mit dem Baum, den setzt der Effekt oben ein.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newBlooms, still])

  // Drehen: waagerecht um den Baum herum, senkrecht von flach bis schräg oben
  const drag = useRef<{ id: number; x: number; y: number; t: number; turning: boolean } | null>(null)
  const turnBy = (dx: number, dy: number) => {
    const n = now.current
    n.around -= dx
    n.above = Math.min(38, Math.max(-6, n.above + dy))
    n.dirty = true
    n.turned = true
  }

  return (
    <div className={`wn-tree${className ? ` ${className}` : ''}`}>
      <canvas
        ref={canvas}
        role="img"
        tabIndex={0}
        aria-label={describe(shoots, blooms)}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, turning: e.pointerType !== 'touch' }
          now.current.held = true
          now.current.spin = 0
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || d.id !== e.pointerId) return
          if (!d.turning) {
            if (Math.abs(e.clientX - d.x) < SIDEWAYS) return
            drag.current = { id: d.id, x: e.clientX, y: e.clientY, t: e.timeStamp, turning: true }
            return
          }
          const dx = (e.clientX - d.x) * 0.45
          turnBy(dx, (e.clientY - d.y) * 0.22)
          const spin = -dx / Math.max(8, e.timeStamp - d.t)
          now.current.spin = Math.max(-MAX_SPIN, Math.min(MAX_SPIN, spin))
          drag.current = { id: d.id, x: e.clientX, y: e.clientY, t: e.timeStamp, turning: true }
        }}
        onPointerUp={(e) => {
          // Wer vor dem Loslassen stehen bleibt, will den Baum genau so lassen.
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
    </div>
  )
}
