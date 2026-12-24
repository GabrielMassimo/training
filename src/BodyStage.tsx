import { useEffect, useRef } from 'react'
import { createFigureScene, type FigureScene } from './body/figure-scene'
import { AT_BACK, BEHIND, FACES, MUSCLE_ORDER, WHOLE, type Face } from './body/muscles3d'
import { loadFigure, type Figure } from './body/stand'
import figureUrl from './body/koerper-stand.bin?url'
import { ease, lerp } from './body/math'
import { reducedMotion } from './motion'
import { REGIONS, type Muscle, type Region } from './muscles'

const FRONT = WHOLE.around
/** So lange bleibt sie vorn und hinten stehen, und so lange dauert der Weg dazwischen. */
const HOLD_MS = 5200
const TURN_MS = 8200
/** Nach dem Loslassen bleibt sie so lange, wie man sie gedreht hat, dann dreht sie sich von selbst weiter. */
const REST_MS = 6000
/** Schneller dreht sie sich nach dem Loslassen nicht weiter, in Grad je Millisekunde */
const MAX_SPIN = 0.3
/** Hingehen zu einem Bereich und wieder zurück */
const GO_MS = 1000
/** Der Bereich leuchtet einmal auf und klingt wieder ab. */
const FLARE_MS = 1900
/** Die anderen Muskeln treten so weit zurück, solange ein Bereich gewählt ist. */
const ASIDE = 0.38
/** So lange braucht die Farbe, bis sie ins Papier gezogen ist. Die Muskeln beginnen kurz nacheinander. */
const SOAK_MS = 1000
const SOAK_GAP_MS = 22
/** Von selbst dreht sie sich so langsam, dass halb so viele Bilder reichen. Das spart Akku. */
const CALM_MS = 30
/**
 * Dauert ein Bild im Schnitt länger als so viele Millisekunden, wird gröber gezeichnet: erst ab dem einen, dann ab
 * dem anderen Wert. Im Stromsparmodus kommen von selbst nur 30 Bilder je Sekunde (33 ms), das heißt nicht, dass das
 * Gerät zu langsam ist.
 */
const SLOW_MS = [38, 50]
/** Über so viele Bilder wird gemessen, bevor sich etwas ändert */
const MEASURED = 45
/** Ab so viel Arbeit nennt die Beschreibung einen Bereich trainiert. */
const TRAINED = 0.3

/** Welche der beiden ruhigen Ansichten von hier aus näher liegt */
const nearest = (around: number) => (Math.cos(((around - FRONT) * Math.PI) / 180) >= 0 ? FRONT : BEHIND)

/** Womit sie beginnt: mit der Seite, auf der mehr trainiert wurde */
function firstView(levels: Record<Muscle, number>) {
  let front = 0
  let back = 0
  for (const m of MUSCLE_ORDER) {
    if (AT_BACK.includes(m)) back += levels[m]
    else front += levels[m]
  }
  return back > front ? BEHIND : FRONT
}

/** Auch der schwächste Ton soll zu sehen sein: „hat mitgeholfen" beginnt nicht bei null. */
const washOf = (level: number) => (level > 0 ? 0.2 + 0.8 * Math.min(1, level) : 0)
const listOf = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}` : names[0])

function describe(levels: Record<Muscle, number>) {
  const names = REGIONS.filter((r) => r.muscles.some((m) => levels[m] >= TRAINED)).map((r) => r.name)
  return names.length ? `Zuletzt trainiert: ${listOf(names)}.` : 'Zuletzt nichts trainiert.'
}

interface Props {
  /** Wie viel jeder Muskel zuletzt gearbeitet hat, 0 bis 1 (siehe levelsOf in src/muscles.ts) */
  levels: Record<Muscle, number>
  /** Zu diesem Bereich dreht sich die Figur und lässt ihn einmal aufleuchten. null = sie dreht sich ruhig weiter */
  focus: Region | null
  /** Tipp auf die Figur: der Bereich unter dem Finger, null = daneben */
  onPick?: (region: Region | null) => void
  /** Das Gerät kann die Figur nicht zeigen. */
  onFail: () => void
  className?: string
}

/**
 * Die stehende Figur in der Statistik: Trainierte Muskeln sind salbeigrün getönt. Ohne Berührung
 * dreht sie sich langsam zwischen Vorder- und Rückseite hin und her und macht an beiden Halt.
 * Mit dem Finger lässt sie sich drehen, senkrecht scrollt die Seite wie gewohnt.
 */
export function BodyStage({ levels, focus, onPick, onFail, className }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const still = reducedMotion()
  // Alles, was sich mit jedem Bild ändert, läuft an React vorbei.
  const now = useRef({
    view: { ...WHOLE, around: firstView(levels) } as Face,
    /** Nach dem Drehen mit dem Finger: Grad je Millisekunde */
    spin: 0,
    held: false,
    /** Weg zu einer Ansicht: von wo, wohin, wie viele Millisekunden davon um sind */
    way: null as null | { from: Face; to: Face; passed: number; all: number },
    /** Uhr des ruhigen Drehens: 0 bis zum Ende von „vorn, hin, hinten, zurück" */
    round: 0,
    /** So lange wartet sie noch, bis sie sich von selbst weiterdreht */
    rest: 0,
    /** Je Muskel: gezeigter Ton, wovon und wohin er sich ändert, und wie weit er gezogen ist */
    wash: new Float32Array(MUSCLE_ORDER.length + 1),
    before: new Float32Array(MUSCLE_ORDER.length + 1),
    after: new Float32Array(MUSCLE_ORDER.length + 1),
    soak: Infinity,
    /** Welcher Bereich hervortritt, wie weit (0 bis 1) und wie lange er schon aufleuchtet */
    region: null as Region | null,
    aside: 0,
    flare: Infinity,
    dirty: true,
  })
  const wake = useRef<() => void>(() => {})
  const tell = useRef({ onPick, onFail, levels })
  tell.current = { onPick, onFail, levels }

  useEffect(() => {
    const n = now.current
    n.before.set(n.wash)
    MUSCLE_ORDER.forEach((m, i) => (n.after[i + 1] = washOf(levels[m])))
    n.soak = still ? Infinity : 0
    if (still) n.wash.set(n.after)
    n.dirty = true
    wake.current()
  }, [levels, still])

  useEffect(() => {
    const n = now.current
    if (focus === n.region) return
    const face = focus && FACES[focus]
    // Auf dem kürzeren Weg dorthin, auch wenn sie schon öfter ganz herumgedreht wurde
    const goal = face ? face.around : nearest(n.view.around)
    const to = goal + Math.round((n.view.around - goal) / 360) * 360
    n.region = focus
    n.spin = 0
    n.flare = focus && !still ? -GO_MS * 0.55 : Infinity
    n.round = goal === BEHIND ? HOLD_MS + TURN_MS : 0
    n.rest = 0
    const target: Face = { ...(face ?? WHOLE), around: to }
    if (still) {
      n.view = target
      n.aside = focus ? 1 : 0
    } else n.way = { from: { ...n.view }, to: target, passed: 0, all: GO_MS + Math.min(900, Math.abs(to - n.view.around) * 5) }
    n.dirty = true
    wake.current()
  }, [focus, still])

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let scene: FigureScene | null = null
    let figure: Figure | null = null
    let frame = 0
    let timer = 0
    let gone = false
    let seen = true
    let last = 0
    let drawn = 0
    // Wie schnell das Gerät zeichnet
    let count = 0
    let spent = 0
    let grade = 0
    const wash = new Float32Array(MUSCLE_ORDER.length + 1)
    const spread = new Float32Array(MUSCLE_ORDER.length + 1)

    const fail = (error: unknown) => {
      if (gone) return
      console.error(error)
      gone = true
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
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

    /** Rechnet alles um so viele Millisekunden weiter. Liefert, ob schnell, ruhig oder gar nicht gezeichnet wird. */
    const advance = (passed: number): 'fast' | 'calm' | number => {
      const n = now.current
      let pace: 'fast' | 'calm' | number = Infinity
      if (n.soak < SOAK_MS + SOAK_GAP_MS * MUSCLE_ORDER.length) {
        n.soak += passed
        pace = 'fast'
      }
      const asideGoal = n.region ? 1 : 0
      if (n.aside !== asideGoal) {
        n.aside = asideGoal > n.aside ? Math.min(1, n.aside + passed / 700) : Math.max(0, n.aside - passed / 700)
        pace = 'fast'
      }
      if (n.flare < FLARE_MS) {
        n.flare += passed
        pace = 'fast'
      }
      if (n.held) return 'fast'
      if (n.way) {
        const w = n.way
        w.passed += passed
        const t = ease(0, w.all, w.passed)
        for (const k of ['around', 'height', 'near', 'wide'] as const) n.view[k] = lerp(w.from[k], w.to[k], t)
        if (w.passed >= w.all) n.way = null
        return 'fast'
      }
      if (Math.abs(n.spin) > 0.002) {
        n.view.around += n.spin * passed
        n.spin *= Math.exp(-passed / 300)
        return 'fast'
      }
      if (still || n.region) return pace
      if (n.rest > 0) {
        n.rest -= passed
        if (n.rest > 0) return pace === Infinity ? n.rest : pace
        // Zur nächsten der beiden Ansichten, von dort geht es ruhig weiter
        const goal = nearest(n.view.around)
        const to = goal + Math.round((n.view.around - goal) / 360) * 360
        n.round = goal === BEHIND ? HOLD_MS + TURN_MS : 0
        n.way = { from: { ...n.view }, to: { ...WHOLE, around: to }, passed: 0, all: 1400 + Math.abs(to - n.view.around) * 22 }
        return 'fast'
      }
      const all = 2 * (HOLD_MS + TURN_MS)
      const was = n.round
      n.round = (n.round + passed) % all
      // Vorn stehen, hindrehen, hinten stehen, zurückdrehen
      const half = n.round % (HOLD_MS + TURN_MS)
      const outward = n.round < HOLD_MS + TURN_MS
      const turning = half > HOLD_MS
      const t = turning ? ease(0, TURN_MS, half - HOLD_MS) : 0
      const want = outward ? lerp(FRONT, BEHIND, t) : lerp(BEHIND, FRONT, t)
      // Ganz herum gedreht zählt mit, sonst spränge sie um 360 Grad.
      const settled = want + Math.round((n.view.around - want) / 360) * 360
      if (turning || was > n.round || settled !== n.view.around) {
        n.view.around = settled
        return pace === 'fast' ? 'fast' : turning ? 'calm' : 'fast'
      }
      return pace === Infinity ? HOLD_MS - half : pace
    }

    const paint = () => {
      const n = now.current
      const flare = n.flare > 0 && n.flare < FLARE_MS ? Math.sin((n.flare / FLARE_MS) * Math.PI) ** 2 : 0
      const own = n.region ? REGIONS.find((r) => r.id === n.region)?.muscles : null
      MUSCLE_ORDER.forEach((m, k) => {
        const i = k + 1
        const t = ease(0, SOAK_MS, n.soak - k * SOAK_GAP_MS)
        n.wash[i] = lerp(n.before[i], n.after[i], t)
        const fresh = n.before[i] < 0.01 && n.after[i] > 0
        const chosen = own?.includes(m) ?? false
        // Neue Farbe zieht von der Mitte des Muskels nach außen, das Aufleuchten ebenso.
        spread[i] = fresh ? t : 1
        wash[i] = (fresh ? n.after[i] * Math.min(1, t * 1.6) : n.wash[i]) * (chosen ? 1 : lerp(1, ASIDE, n.aside))
        if (chosen && flare > 0) {
          // Was nicht trainiert ist, schimmert nur auf. Sonst sähe es kurz so aus, als wäre es dran gewesen.
          const bare = wash[i] < 0.01
          if (bare) spread[i] = Math.min(1, flare * 1.3)
          wash[i] = Math.min(1, wash[i] + flare * (bare ? 0.24 : 0.42))
        }
      })
      scene?.draw({ ...n.view, wash, spread })
      n.dirty = false
    }

    const tick = (time: number) => {
      frame = 0
      if (gone || !scene || !seen || document.hidden) return
      // Nach einer Unterbrechung nicht springen: höchstens ein Zehntel je Bild weiter.
      const passed = last === 0 ? 0 : Math.min(time - last, 100)
      if (last !== 0) measure(time - last)
      last = time
      const pace = advance(passed)
      if (now.current.dirty || pace === 'fast' || (pace === 'calm' && time - drawn >= CALM_MS)) {
        paint()
        drawn = time
      }
      if (typeof pace !== 'number') frame = requestAnimationFrame(tick)
      else if (pace !== Infinity) {
        // Bis zur nächsten Bewegung ruht alles, auch die Uhr des Bildschirms.
        last = 0
        timer = window.setTimeout(() => {
          const n = now.current
          if (n.rest > 0) n.rest = 0.01
          else n.round += pace + 1
          run()
        }, pace)
      } else last = 0
    }
    const run = () => {
      window.clearTimeout(timer)
      if (frame === 0 && !gone && scene) frame = requestAnimationFrame(tick)
    }
    wake.current = () => {
      now.current.dirty = true
      run()
    }

    // Nur der jüngste Aufbau gilt. Nimmt das iPhone der App mittendrin die Grafik weg, beginnt ein neuer.
    let round = 0
    const open = async () => {
      const mine = ++round
      const wanted = () => !gone && mine === round
      figure ??= await loadFigure(figureUrl)
      if (!wanted()) return
      const made = await createFigureScene(element, figure, wanted)
      if (!wanted()) return made?.dispose()
      if (!made) throw new Error('Kein WebGL 2')
      scene = made
      last = count = spent = grade = 0
      const n = now.current
      if (!still) {
        // Beim Erscheinen dreht sie sich ein Stück herein, während die Farbe ins Papier zieht.
        n.before.fill(0)
        n.soak = -250
        if (!n.region) {
          const around = firstView(tell.current.levels)
          n.way = { from: { ...WHOLE, around: around - 44 }, to: { ...WHOLE, around }, passed: 0, all: 2100 }
          // Auch die Uhr des Drehens beginnt auf dieser Seite, sonst spränge die Figur danach.
          n.round = around === BEHIND ? HOLD_MS + TURN_MS : 0
          n.rest = n.spin = 0
        }
      }
      element.dataset.ready = ''
      wake.current()
    }
    open().catch(fail)

    // Nimmt das iPhone der App die Grafik weg (etwa im Hintergrund), wird alles neu aufgebaut.
    const lost = (event: Event) => {
      event.preventDefault()
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
      frame = 0
      round++
      scene = null
      delete element.dataset.ready
    }
    const back = () => void open().catch(fail)
    const shown = () => {
      last = 0
      wake.current()
    }
    // Außerhalb des Bildschirms wird nicht gezeichnet.
    const watch = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting
      if (seen) shown()
    })
    const redraw = new ResizeObserver(() => wake.current())
    watch.observe(element)
    redraw.observe(element)
    document.addEventListener('visibilitychange', shown)
    element.addEventListener('webglcontextlost', lost)
    element.addEventListener('webglcontextrestored', back)
    pick.current = (x, y) => {
      const muscle = scene?.muscleAt(x, y)
      return REGIONS.find((r) => muscle && r.muscles.includes(muscle))?.id ?? null
    }
    return () => {
      gone = true
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
      watch.disconnect()
      redraw.disconnect()
      document.removeEventListener('visibilitychange', shown)
      element.removeEventListener('webglcontextlost', lost)
      element.removeEventListener('webglcontextrestored', back)
      wake.current = () => {}
      scene?.dispose()
    }
  }, [still])

  // Drehen: waagerecht um die Figur herum. Senkrechtes Wischen gehört der Seite.
  const pick = useRef<(x: number, y: number) => Region | null>(() => null)
  const drag = useRef<{ id: number; x: number; t: number; far: number } | null>(null)
  const turnBy = (degrees: number) => {
    const n = now.current
    n.view.around += degrees
    // Ist der Blick gerade unterwegs, kommt er trotzdem an, nur die Richtung bestimmt jetzt der Finger.
    if (n.way) {
      n.way.from.around = n.view.around
      n.way.to.around = n.view.around
    }
    n.rest = REST_MS
    wake.current()
  }
  const release = () => {
    drag.current = null
    now.current.held = false
    wake.current()
  }

  return (
    <canvas
      ref={canvas}
      className={`wn-body${className ? ` ${className}` : ''}`}
      role="img"
      tabIndex={0}
      aria-label={`Figur von allen Seiten. ${describe(levels)} Mit den Pfeiltasten drehen.`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { id: e.pointerId, x: e.clientX, t: e.timeStamp, far: 0 }
        const n = now.current
        n.held = true
        n.spin = 0
        n.rest = REST_MS
        wake.current()
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d || d.id !== e.pointerId) return
        const dx = (e.clientX - d.x) * 0.55
        const far = d.far + Math.abs(e.clientX - d.x)
        drag.current = { id: d.id, x: e.clientX, t: e.timeStamp, far }
        // Ein Tipp mit unruhigem Finger soll noch nichts drehen.
        if (far < 4) return
        turnBy(-dx)
        now.current.spin = Math.max(-MAX_SPIN, Math.min(MAX_SPIN, -dx / Math.max(8, e.timeStamp - d.t)))
      }}
      onPointerUp={(e) => {
        const d = drag.current
        // Wer vor dem Loslassen stehen bleibt, will die Figur genau so lassen.
        if (d && e.timeStamp - d.t > 80) now.current.spin = 0
        if (d && d.far < 4 && tell.current.onPick) {
          const box = e.currentTarget.getBoundingClientRect()
          tell.current.onPick(pick.current(e.clientX - box.left, e.clientY - box.top))
        }
        release()
      }}
      onPointerCancel={() => {
        now.current.spin = 0
        release()
      }}
      onKeyDown={(e) => {
        const move = { ArrowLeft: 15, ArrowRight: -15 }[e.key]
        if (move === undefined) return
        e.preventDefault()
        turnBy(move)
      }}
    />
  )
}
