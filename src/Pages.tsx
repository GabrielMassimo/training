import { useCallback, useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { reducedMotion } from './motion'

export interface PageItem {
  id: string
  name: string
  content: ReactNode
}

interface Props {
  /** Wofür die Namen stehen, für die Sprachausgabe */
  label: string
  pages: PageItem[]
  /** Kennung der Seite, die gerade offen ist */
  open: string
  onOpen: (id: string) => void
}

/** Ein Weg der Seiten: wo er begann, wohin er führt und wo die Namen dabei standen */
interface Way {
  from: number
  to: number
  start: number
  /** Ein Tipp auf einen Namen: Das Ziel steht fest, auch wenn Seiten dazwischen liegen. */
  fixed: boolean
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** Steht genau auf einer Seite, abgesehen von Rundung */
const isAt = (at: number, page: number) => Math.abs(at - page) < 0.01

/**
 * Seiten nebeneinander: Oben stehen ihre Namen, darunter wischt man von einer zur nächsten. Ein Tipp
 * auf einen Namen springt dorthin. Jede Seite scrollt für sich, deshalb füllt das Ganze den Platz, den
 * der Bildschirm übrig lässt (`.wn-pages` in src/walnut.css). Gewischt wird mit dem Scrollen des
 * Browsers, das läuft auf dem iPhone von selbst flüssig.
 */
export function Pages({ label, pages, open, onOpen }: Props) {
  const key = useId()
  const row = useRef<HTMLDivElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  const mark = useRef<HTMLSpanElement>(null)
  const index = Math.max(0, pages.findIndex((page) => page.id === open))
  const now = useRef(index)
  now.current = index
  /** Wo die Seiten zuletzt standen */
  const last = useRef(index)
  const way = useRef<Way | null>(null)

  /**
   * Der Strich unter den Namen folgt dem Finger, und die Namen rücken nach, bis der offene in der Mitte steht.
   * Sie beginnen immer dort, wo sie gerade stehen: Man kann sie vorher selbst verschoben haben.
   * at: Stelle zwischen den Seiten, 1,5 = zwischen der zweiten und dritten
   */
  const follow = useCallback((at: number) => {
    const bar = tabs.current
    const line = mark.current
    if (!bar || !line) return
    const names = bar.querySelectorAll<HTMLElement>('[role=tab]')
    const a = names[Math.floor(at)]
    const b = names[Math.ceil(at)] ?? a
    if (!a) return
    const part = at - Math.floor(at)
    line.style.transform = `translateX(${mix(a.offsetLeft, b.offsetLeft, part)}px) scaleX(${mix(a.offsetWidth, b.offsetWidth, part)})`

    const centered = (page: number) => {
      const name = names[page]
      return Math.min(bar.scrollWidth - bar.clientWidth, Math.max(0, name.offsetLeft + (name.offsetWidth - bar.clientWidth) / 2))
    }
    let go = way.current
    if (!go?.fixed && at !== last.current) {
      // Beim Wischen geht es zur nächsten Seite in der Richtung des Fingers.
      const from = go?.from ?? last.current
      const to = at > from ? Math.floor(from) + 1 : Math.ceil(from) - 1
      go = way.current = { from, to, start: go?.start ?? bar.scrollLeft, fixed: false }
    }
    last.current = at
    if (!go || go.from === go.to) return
    const done = (at - go.from) / (go.to - go.from)
    if (names[go.to]) bar.scrollLeft = mix(go.start, centered(go.to), Math.min(1, Math.max(0, done)))
    if (isAt(at, go.to) || (!go.fixed && (done > 1 || isAt(at, go.from)))) way.current = null
  }, [])

  /** Die Namen gleich an ihren Platz, ohne Weg */
  const settle = useCallback(() => {
    const bar = tabs.current
    const name = bar?.querySelectorAll<HTMLElement>('[role=tab]')[now.current]
    if (!bar || !name) return
    way.current = null
    last.current = now.current
    follow(now.current)
    bar.scrollLeft = name.offsetLeft + (name.offsetWidth - bar.clientWidth) / 2
  }, [follow])

  /** Greift der Finger in einen laufenden Sprung, bestimmt ab jetzt er die Richtung. */
  const grab = () => {
    if (way.current) way.current = tabs.current && { from: last.current, to: last.current, start: tabs.current.scrollLeft, fixed: false }
  }

  // Beim Öffnen und nach dem Drehen des Geräts steht die offene Seite ohne Bewegung da.
  useLayoutEffect(() => {
    const el = row.current
    const bar = tabs.current
    if (!el || !bar) return
    let wide = 0
    const place = () => {
      if (el.clientWidth !== wide) {
        wide = el.clientWidth
        el.scrollLeft = now.current * wide
      }
      settle()
    }
    place()
    const watch = new ResizeObserver(place)
    watch.observe(el)
    // Ist die Schrift geladen, sind die Namen anders breit.
    for (const name of bar.children) watch.observe(name)
    return () => watch.disconnect()
  }, [settle, pages.length])

  const scrolled = () => {
    const el = row.current
    if (!el || el.clientWidth === 0) return
    // Am Rand federt das iPhone über die erste und letzte Seite hinaus.
    const at = Math.min(pages.length - 1, Math.max(0, el.scrollLeft / el.clientWidth))
    follow(at)
    const next = pages[Math.round(at)]
    if (next && next.id !== open) onOpen(next.id)
  }

  const show = (i: number) => {
    const el = row.current
    if (!el || !tabs.current) return
    way.current = isAt(last.current, i) ? null : { from: last.current, to: i, start: tabs.current.scrollLeft, fixed: true }
    el.scrollTo({ left: i * el.clientWidth, behavior: reducedMotion() ? 'auto' : 'smooth' })
  }

  const step = (event: KeyboardEvent) => {
    const to = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: pages.length - 1 }[event.key]
    if (to === undefined || !pages[to]) return
    event.preventDefault()
    tabs.current?.querySelectorAll<HTMLElement>('[role=tab]')[to]?.focus({ preventScroll: true })
    show(to)
  }

  return (
    <div className="wn-pages">
      <div ref={tabs} className="wn-pages__tabs" role="tablist" aria-label={label} onKeyDown={step}>
        {pages.map((page, i) => (
          <button
            key={page.id}
            type="button"
            role="tab"
            id={`${key}-tab-${page.id}`}
            aria-controls={`${key}-page-${page.id}`}
            aria-selected={i === index}
            tabIndex={i === index ? 0 : -1}
            onClick={() => show(i)}
          >
            {page.name}
          </button>
        ))}
        <span ref={mark} className="wn-pages__mark" aria-hidden="true" />
      </div>
      <div ref={row} className="wn-pages__row" onScroll={scrolled} onPointerDown={grab}>
        {pages.map((page, i) => (
          <div
            key={page.id}
            role="tabpanel"
            id={`${key}-page-${page.id}`}
            aria-labelledby={`${key}-tab-${page.id}`}
            className="wn-pages__page"
            // Was neben dem Bildschirm liegt, ist mit Tastatur und Sprachausgabe nicht zu erreichen.
            inert={i !== index}
          >
            {page.content}
          </div>
        ))}
      </div>
    </div>
  )
}
