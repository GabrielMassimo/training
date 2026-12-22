import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { flushSync } from 'react-dom'
import { reducedMotion } from './motion'

/*
 * Übungen mit dem Finger verschieben, auch vom einen Workout ins andere.
 *
 * Die Zeile folgt dem Finger, die anderen machen Platz. Solange gezogen wird, bleibt die Seite
 * selbst unverändert: Alles wird nur verschoben gezeichnet (transform). Würden die Zeilen dabei
 * schon umsortiert, verlöre das iPhone die Berührung. Erst beim Loslassen kommt die neue Ordnung.
 *
 * Die Seite markiert, was mitspielt: Zeilen mit data-row="Kennung" und alles, was zwischen den
 * beiden Listen steht (Knopf, Überschrift), mit data-between.
 */

/** So lange muss eine Zeile gedrückt sein, bis sie sich löst. Kürzer wäre beim Scrollen im Weg. */
const HOLD_MS = 300
/** Bewegt sich der Finger vorher weiter als das, will er scrollen oder tippen. */
const HOLD_SLOP = 8
/** Nach dem Loslassen zählt ein Tipp so lange nicht, sonst öffnet sich die Übung. */
const QUIET_MS = 350
/** In diesem Abstand zum oberen und unteren Rand scrollt die Seite beim Ziehen mit. */
const EDGE = 84
/** Höchstens so viele px je Bild */
const EDGE_SPEED = 11
/** Höhe der Leiste am unteren Rand (--tabbar-h in src/walnut.css) */
const TABBAR = 68

const GLIDE_MS = 260
const GLIDE_EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

/** Eine Zeile oder alles, was zwischen den beiden Listen steht (id: null) */
interface Block {
  id: string | null
  elements: HTMLElement[]
  top: number
  height: number
}

interface Drag {
  pointerId: number
  blocks: Block[]
  /** Platz in blocks, an dem die Zeile war und an dem sie gerade landen würde */
  from: number
  to: number
  startY: number
  startScroll: number
  y: number
  frame: number
}

function findBlocks(root: HTMLElement): Block[] {
  const blocks: Block[] = []
  for (const element of root.querySelectorAll<HTMLElement>('[data-row], [data-between]')) {
    const box = element.getBoundingClientRect()
    const top = box.top + window.scrollY
    const id = element.dataset.row ?? null
    const last = blocks[blocks.length - 1]
    if (id === null && last?.id === null) {
      last.elements.push(element)
      last.height = top + box.height - last.top
    } else {
      blocks.push({ id, elements: [element], top, height: box.height })
    }
  }
  return blocks
}

const shift = (block: Block, y: number) => {
  for (const element of block.elements) element.style.transform = y === 0 ? '' : `translateY(${y}px)`
}

/**
 * onPlace bekommt die Kennung der Zeile, die Nummer der Liste (0 oder 1) und den Platz darin.
 * Es muss die neue Ordnung sofort in den Zustand schreiben, nicht erst nach dem Speichern.
 */
export function useReorder(onPlace: (id: string, list: number, index: number) => void) {
  const root = useRef<HTMLElement>(null)
  const drag = useRef<Drag | null>(null)
  const quietUntil = useRef(0)
  const place = useRef(onPlace)
  place.current = onPlace
  /** Kennung der Zeile, die gerade am Finger hängt */
  const [lifted, setLifted] = useState<string | null>(null)

  /** Ändert die Ordnung und lässt alle Zeilen von dort, wo sie eben waren, an ihren Platz gleiten. */
  const settle = (update: () => void) => {
    const rows = () =>
      Array.from(root.current?.querySelectorAll<HTMLElement>('[data-row], [data-between]') ?? [])
    const keyOf = (element: HTMLElement) => element.dataset.row ?? `|${element.dataset.between}`
    const before = new Map(rows().map((el) => [keyOf(el), el.getBoundingClientRect().top]))
    const held = drag.current?.blocks[drag.current.from].id
    for (const element of rows()) element.style.transform = ''
    flushSync(update)
    if (reducedMotion()) return
    for (const element of rows()) {
      const old = before.get(keyOf(element))
      if (old === undefined) continue
      const delta = old - element.getBoundingClientRect().top
      if (Math.abs(delta) < 0.5) continue
      // Die losgelassene Zeile bleibt oben, bis sie liegt.
      const zIndex = element.dataset.row === held ? 2 : 0
      element.animate(
        [
          { transform: `translateY(${delta}px)`, zIndex },
          { transform: 'none', zIndex },
        ],
        { duration: GLIDE_MS, easing: GLIDE_EASE },
      )
    }
  }

  /** Zeichnet den Stand: die Zeile am Finger, die anderen um ihre Höhe verschoben. */
  const update = () => {
    const d = drag.current
    if (!d) return
    const me = d.blocks[d.from]
    const first = d.blocks[0]
    const last = d.blocks[d.blocks.length - 1]
    const wanted = d.y - d.startY + window.scrollY - d.startScroll
    const dy = Math.min(
      last.top + last.height - me.top - me.height,
      Math.max(first.top - me.top, wanted),
    )
    shift(me, dy)

    // Die vordere Kante entscheidet: Ist sie über die Mitte eines Nachbarn, tauschen die beiden.
    let to = d.from
    d.blocks.forEach((block, i) => {
      const middle = block.top + block.height / 2
      if (i > d.from && me.top + me.height + dy > middle) to = i
      if (i < d.from && me.top + dy < middle) to = Math.min(to, i)
    })
    if (to === d.to) return
    d.to = to
    d.blocks.forEach((block, i) => {
      if (i === d.from) return
      const up = i > d.from && i <= to
      const down = i < d.from && i >= to
      shift(block, up ? -me.height : down ? me.height : 0)
    })
  }

  // Am Rand scrollt die Seite mit, je näher am Rand, desto schneller.
  const edge = () => {
    const d = drag.current
    if (!d) return
    const bottom = window.innerHeight - TABBAR - EDGE
    const over = d.y < EDGE ? d.y - EDGE : d.y > bottom ? d.y - bottom : 0
    if (over !== 0) {
      const speed = Math.max(-1, Math.min(1, over / EDGE)) * EDGE_SPEED
      window.scrollBy(0, speed)
      update()
    }
    d.frame = requestAnimationFrame(edge)
  }

  const onMove = (event: globalThis.PointerEvent) => {
    const d = drag.current
    if (!d || event.pointerId !== d.pointerId) return
    d.y = event.clientY
    update()
  }

  const finish = (keep: boolean) => {
    const d = drag.current
    if (!d) return
    cancelAnimationFrame(d.frame)
    stopListening()
    quietUntil.current = performance.now() + QUIET_MS
    const id = d.blocks[d.from].id as string
    const rest = d.blocks.filter((_, i) => i !== d.from)
    const above = rest.slice(0, d.to)
    const divider = above.findIndex((block) => block.id === null)
    const moved = keep && d.to !== d.from
    settle(() => {
      setLifted(null)
      if (moved) {
        if (divider < 0) place.current(id, 0, above.length)
        else place.current(id, 1, above.length - divider - 1)
      }
    })
    drag.current = null
  }

  const onUp = (event: globalThis.PointerEvent) => {
    if (event.pointerId === drag.current?.pointerId) finish(true)
  }
  const onCancel = (event: globalThis.PointerEvent) => {
    if (event.pointerId === drag.current?.pointerId) finish(false)
  }
  const onEscape = (event: globalThis.KeyboardEvent) => {
    if (event.key === 'Escape') finish(false)
  }

  // Dieselben Funktionen beim An- und Abmelden, auch wenn zwischendurch neu gezeichnet wurde
  const listeners = useRef<(() => void) | null>(null)
  const stopListening = () => {
    listeners.current?.()
    listeners.current = null
  }

  const begin = (id: string, pointerId: number, y: number) => {
    if (drag.current || !root.current) return
    const blocks = findBlocks(root.current)
    const from = blocks.findIndex((block) => block.id === id)
    if (from < 0) return
    drag.current = {
      pointerId,
      blocks,
      from,
      to: from,
      startY: y,
      startScroll: window.scrollY,
      y,
      frame: requestAnimationFrame(edge),
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onEscape)
    listeners.current = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('keydown', onEscape)
    }
    setLifted(id)
  }

  const waiting = useRef<(() => void) | null>(null)

  /** Für die Zeile: gedrückt halten löst sie. Tippen und Scrollen gehen wie gewohnt. */
  const hold = (id: string) => (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary || drag.current) return
    waiting.current?.()
    const { pointerId, clientX, clientY } = event
    let y = clientY
    const move = (e: globalThis.PointerEvent) => {
      y = e.clientY
      if (Math.hypot(e.clientX - clientX, e.clientY - clientY) > HOLD_SLOP) stop()
    }
    const stop = () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      waiting.current = null
    }
    const timer = window.setTimeout(() => {
      stop()
      begin(id, pointerId, y)
    }, HOLD_MS)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    waiting.current = stop
  }

  /** Für den Griff: Die Zeile hängt sofort am Finger. */
  const grab = (id: string) => (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary) return
    begin(id, event.pointerId, event.clientY)
  }

  useEffect(() => {
    const element = root.current
    // Hängt eine Zeile am Finger, darf die Seite nicht scrollen. Das geht nur mit einem
    // Zuhörer, der von Anfang an da ist und ausdrücklich eingreifen darf (passive: false).
    const block = (event: TouchEvent) => {
      if (drag.current && event.cancelable) event.preventDefault()
    }
    element?.addEventListener('touchmove', block, { passive: false })
    return () => {
      element?.removeEventListener('touchmove', block)
      waiting.current?.()
      stopListening()
      if (drag.current) cancelAnimationFrame(drag.current.frame)
      drag.current = null
    }
  }, [])

  /** Gehört an das Element um beide Listen */
  const area = {
    ref: root,
    onClickCapture: (event: MouseEvent) => {
      if (performance.now() > quietUntil.current) return
      event.preventDefault()
      event.stopPropagation()
    },
    onContextMenu: (event: MouseEvent) => {
      if (drag.current || waiting.current) event.preventDefault()
    },
  }

  return { area, lifted, hold, grab, settle }
}

/** Pfeiltasten am Griff: eine Zeile höher oder tiefer. null = eine andere Taste */
export const arrowStep = (event: KeyboardEvent): -1 | 1 | null =>
  event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : null
