import { useEffect, useState, type CSSProperties, type PointerEvent } from 'react'

/*
 * Diagramme ohne Zusatzbibliothek. Regeln:
 * - Balken sind braun, Linien salbeigrün. Der gewählte Wert ist kräftig, der Rest zurückgenommen.
 * - Balken, die ihr Ziel erreichen, sind ebenfalls grün (`reached`).
 * - Unter jedem Diagramm steht in Worten, was der gewählte Balken oder Punkt bedeutet.
 *   Antippen wählt einen anderen. Ohne Antippen ist der neueste gewählt.
 */

export interface Tick {
  value: number
  label: string
  /** Ziellinie statt Hilfslinie: gestrichelt und über den Balken */
  goal?: boolean
}

export interface BarItem {
  key: string
  value: number
  /** Ausgeschriebene Bedeutung, z. B. "Diese Woche · 2 Trainings" */
  label: string
  /** true = das Ziel ist erreicht. Der Balken ist dann grün. */
  reached?: boolean
}

interface BarChartProps {
  /** Wofür das Diagramm steht, für Vorlese-Funktionen */
  name: string
  bars: BarItem[]
  /** Höchster Wert der Skala */
  max: number
  ticks: Tick[]
  /** Wort rechts neben der Ziellinie, z. B. "Ziel" */
  goalLabel?: string
}

export function BarChart({ name, bars, max, ticks, goalLabel }: BarChartProps) {
  const [pickedKey, setPickedKey] = useState<string | null>(null)
  const found = bars.findIndex((b) => b.key === pickedKey)
  const picked = found >= 0 ? found : bars.length - 1
  const percent = (value: number) => `${(Math.min(value, max) / max) * 100}%`

  return (
    <div className="chart">
      <div
        className={goalLabel ? 'chart__plot has-goal' : 'chart__plot'}
        role="group"
        aria-label={name}
      >
        {ticks.map((tick) => (
          <div
            key={tick.value}
            className={tick.goal ? 'chart__grid is-goal' : 'chart__grid'}
            style={{ bottom: percent(tick.value) }}
          >
            <span className="chart__tick">{tick.label}</span>
            {tick.goal && goalLabel && (
              <span className="chart__tick chart__tick--end">{goalLabel}</span>
            )}
          </div>
        ))}
        <div className="chart__bars">
          {bars.map((bar, i) => (
            <button
              key={bar.key}
              type="button"
              className={i === picked ? 'chart__slot is-picked' : 'chart__slot'}
              aria-label={bar.label}
              aria-pressed={i === picked}
              onClick={() => setPickedKey(bar.key)}
              onFocus={() => setPickedKey(bar.key)}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setPickedKey(bar.key)}
            >
              {bar.value > 0 && (
                <span
                  className={bar.reached ? 'chart__bar is-reached' : 'chart__bar'}
                  // --i: Platz des Balkens, damit die Balken beim Öffnen nacheinander wachsen
                  style={{ height: percent(bar.value), '--i': i } as CSSProperties}
                />
              )}
            </button>
          ))}
        </div>
      </div>
      <p className="chart__readout wn-detail" aria-live="polite">
        {bars[picked]?.label}
      </p>
    </div>
  )
}

export interface LinePoint {
  key: string
  /** Waagerechte Lage, 0 (links) bis 100 (rechts) */
  x: number
  value: number
  /** Ausgeschriebene Bedeutung, z. B. "Do., 17. Dez. · 24 kg" */
  label: string
  /** Als Ring statt als gefüllter Punkt zeichnen, z. B. für Werte ohne Datum */
  hollow?: boolean
}

interface LineChartProps {
  name: string
  points: LinePoint[]
  /** Unterer und oberer Rand der Skala */
  min: number
  max: number
  ticks: Tick[]
  /** Erklärt die Ringe, falls es welche gibt, z. B. "vor der App" */
  hollowLabel?: string
}

/** Ab so vielen Punkten wird nur noch der gewählte als Punkt gezeichnet. */
const MAX_DOTS = 24

export function LineChart({ name, points, min, max, ticks, hollowLabel }: LineChartProps) {
  const [pickedKey, setPickedKey] = useState<string | null>(null)
  const found = points.findIndex((p) => p.key === pickedKey)
  const picked = found >= 0 ? found : points.length - 1

  // Nur direkt nach dem Öffnen zeichnet sich die Linie. Danach erscheinen Punkte sofort,
  // sonst käme der gewählte Punkt bei jedem Antippen verzögert.
  const [fresh, setFresh] = useState(true)
  useEffect(() => {
    const id = window.setTimeout(() => setFresh(false), 1200)
    return () => window.clearTimeout(id)
  }, [])

  const xs = points.map((p) => p.x)
  const y = (value: number) => (max === min ? 50 : (1 - (value - min) / (max - min)) * 100)

  // Wählt den Punkt, der dem Finger waagerecht am nächsten liegt.
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointermove' && e.pointerType !== 'mouse' && e.buttons === 0) return
    const box = e.currentTarget.getBoundingClientRect()
    const at = ((e.clientX - box.left) / box.width) * 100
    let nearest = 0
    xs.forEach((x, i) => {
      if (Math.abs(x - at) < Math.abs(xs[nearest] - at)) nearest = i
    })
    setPickedKey(points[nearest].key)
  }

  return (
    <div className={fresh ? 'chart is-fresh' : 'chart'}>
      <div className="chart__plot chart__plot--line" role="img" aria-label={name}>
        {ticks.map((tick) => (
          <div key={tick.value} className="chart__grid" style={{ top: `${y(tick.value)}%` }}>
            <span className="chart__tick">{tick.label}</span>
          </div>
        ))}
        <div className="chart__inner" onPointerDown={pick} onPointerMove={pick}>
          <span className="chart__cross" style={{ left: `${xs[picked]}%` }} />
          <svg className="chart__line" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polyline
              points={points.map((p, i) => `${xs[i]},${y(p.value)}`).join(' ')}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {points.map((p, i) =>
            i === picked || points.length <= MAX_DOTS ? (
              <span
                key={p.key}
                className={`chart__dot${p.hollow ? ' is-hollow' : ''}${i === picked ? ' is-picked' : ''}`}
                // --x: Lage von links, damit die Punkte mit der Linie erscheinen
                style={{ left: `${xs[i]}%`, top: `${y(p.value)}%`, '--x': xs[i] } as CSSProperties}
              />
            ) : null,
          )}
        </div>
      </div>
      <div className="chart__foot">
        <p className="chart__readout wn-detail" aria-live="polite">
          {points[picked]?.label}
        </p>
        {hollowLabel && points.some((p) => p.hollow) && (
          <p className="chart__legend">
            <span className="chart__key" aria-hidden="true" />
            {hollowLabel}
          </p>
        )}
      </div>
    </div>
  )
}

/** Kleine Verlaufslinie ohne Beschriftung, für Listenzeilen. Braucht mindestens zwei Werte. */
export function Sparkline({ points }: { points: { x: number; value: number }[] }) {
  if (points.length < 2) return null
  const xs = points.map((p) => p.x)
  const ys = scale(points.map((p) => p.value)).map((v) => 100 - v)
  return (
    <span className="spark" aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <polyline
          points={points.map((_, i) => `${xs[i]},${ys[i]}`).join(' ')}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  )
}

/** Verteilt Werte auf 0 bis 100. Sind alle gleich, landen sie in der Mitte. */
function scale(values: number[]): number[] {
  const min = Math.min(...values)
  const max = Math.max(...values)
  return values.map((v) => (max === min ? 50 : ((v - min) / (max - min)) * 100))
}

export interface Scale {
  min: number
  max: number
  /** Werte, an denen eine Hilfslinie steht */
  ticks: number[]
}

/**
 * Skala für Balken: beginnt bei 0 und endet am höchsten Wert.
 * Dazwischen liegen höchstens drei Hilfslinien an glatten Zahlen.
 */
export function barScale(values: number[], steps: number[]): Scale {
  const high = Math.max(...values)
  const step = steps.find((s) => Math.floor(high / s) <= 3) ?? steps[steps.length - 1]
  const count = Math.max(1, Math.floor(high / step))
  const ticks = Array.from({ length: count }, (_, i) => (i + 1) * step)
  return { min: 0, max: Math.max(high, ticks[count - 1]), ticks }
}

/**
 * Skala für eine Linie: umschließt die Werte knapp, mit höchstens vier Hilfslinien
 * an glatten Zahlen. Sind alle Werte gleich, liegt die eine Hilfslinie in der Mitte.
 */
export function lineScale(values: number[], steps: number[]): Scale {
  const low = Math.min(...values)
  const high = Math.max(...values)
  if (low === high) {
    const pad = steps[0] * 2
    return { min: low - pad, max: high + pad, ticks: [low] }
  }
  const fits = (s: number) => Math.round((Math.ceil(high / s) * s - Math.floor(low / s) * s) / s) <= 3
  const step = steps.find(fits) ?? steps[steps.length - 1]
  const min = Math.floor(low / step) * step
  const max = Math.ceil(high / step) * step
  const count = Math.round((max - min) / step) + 1
  return { min, max, ticks: Array.from({ length: count }, (_, i) => min + i * step) }
}
