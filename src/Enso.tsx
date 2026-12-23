import { useId, type Ref } from 'react'
import { DrawnCheck } from './motion'

/*
 * Der Pinselkreis (Ensō), mit einem einzigen Zug gemalt: Er setzt oben kräftig an, wird im Lauf
 * dünner und läuft trocken aus, bevor er sich ganz schließt. In der App zeigt er, dass etwas rund
 * wird: die Pause zwischen zwei Sätzen und der Abschluss eines Trainings, einer Dehnrunde oder
 * einer Atemübung. Gerechnet aus festen Zahlen, ohne Bilddatei.
 */

/** Mitte und Radius im Feld von 100 × 100 */
const MID = 50
const RADIUS = 42
/** Der Zug beginnt kurz nach zwölf Uhr und endet kurz davor. */
const FROM = -86
const SWEEP = 350
const STEPS = 120

/** Halbe Breite des Strichs an der Stelle s (0 = Ansatz, 1 = Ende) */
function half(s: number): number {
  const press = Math.min(1, s / 0.035) ** 0.6
  const lift = Math.min(1, (1 - s) / 0.16) ** 0.7
  const hand = 3.1 - 1.15 * s + 0.35 * Math.sin(s * 9.4 + 0.7) + 0.22 * Math.sin(s * 23 + 2)
  return Math.max(0.12, hand * press * lift)
}

/** Die Hand geht nie genau im Kreis. */
const drift = (s: number) => 0.7 * Math.sin(s * 5.2 + 0.4) - 1.5 * s * s

const at = (s: number, offset: number): string => {
  const angle = ((FROM + SWEEP * s) * Math.PI) / 180
  const r = RADIUS + drift(s) + offset
  return `${(MID + r * Math.cos(angle)).toFixed(2)} ${(MID + r * Math.sin(angle)).toFixed(2)}`
}

const steps = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS)

const STROKE = `M${steps.map((s) => at(s, half(s))).join('L')}L${[...steps]
  .reverse()
  .map((s) => at(s, -half(s) * 0.92))
  .join('L')}Z`

/** Wo der Pinsel trocken wird, bleiben feine Spuren frei: von, bis (Anteil des Zugs), Lage quer zum Strich */
const DRY: [number, number, number][] = [
  [0.5, 0.74, 0.35],
  [0.62, 0.97, -0.3],
  [0.7, 0.9, 0.05],
  [0.8, 1, 0.42],
]

const streak = ([from, to, across]: [number, number, number]) =>
  `M${Array.from({ length: 25 }, (_, i) => {
    const s = from + ((to - from) * i) / 24
    return at(s, half(s) * across * 1.5)
  }).join('L')}`

const STREAKS = DRY.map(streak)

interface Props {
  size: number
  /** Element, dessen `strokeDashoffset` von 1 (leer) bis 0 (geschlossen) den Fortschritt zeigt */
  reveal?: Ref<SVGCircleElement>
  /** true = der Kreis malt sich beim Erscheinen von selbst (Animation `enso-draw` in src/styles.css) */
  draws?: boolean
  className?: string
}

/** Zeichnet den Pinselkreis in der Textfarbe. Mit `reveal` wächst er, mit `draws` malt er sich selbst. */
export function Enso({ size, reveal, draws, className }: Props) {
  const id = useId()
  return (
    <svg
      className={`enso${draws ? ' enso--draws' : ''}${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
    >
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
        <circle
          ref={reveal}
          className="enso__reveal"
          cx={MID}
          cy={MID}
          r={RADIUS}
          pathLength={1}
          fill="none"
          stroke="#fff"
          strokeWidth={16}
          strokeDasharray="1 1.2"
          strokeDashoffset={reveal ? 1 : 0}
          transform={`rotate(-90 ${MID} ${MID})`}
        />
        {STREAKS.map((d, i) => (
          <path key={i} d={d} fill="none" stroke="#000" strokeWidth={0.55} strokeLinecap="round" />
        ))}
      </mask>
      <path d={STROKE} fill="currentColor" mask={`url(#${id})`} />
    </svg>
  )
}

/** Geschafft: Der Pinselkreis malt sich, dann kommt der Haken. Für den Abschluss von Training, Dehnen und Atmen. */
export function DoneMark() {
  return (
    <div className="wn-sum-mark" aria-hidden="true">
      <Enso size={92} draws />
      <DrawnCheck size={36} />
    </div>
  )
}

/** Ein Pinselstrich nach unten, im Feld von 12 × 30: setzt breit an und läuft spitz aus */
const TALLY = 'M4.1 2.6C5.6 1.4 7.9 1.7 8.2 3.2C8.5 8 7.9 15 7.3 21.5C7 24.6 6.5 27.3 5.9 28.6C5.2 26.6 4.9 23.4 4.8 20C4.6 13.6 4.3 7.8 3.5 4.3C3.3 3.6 3.6 3 4.1 2.6Z'

/** Gezählte Sätze als Pinselstriche, der fünfte liegt quer über den vier davor */
export function Tally({ count }: { count: number }) {
  const groups = Math.ceil(count / 5)
  const width = Math.max(1, groups) * 52
  // Die Striche stehen etwas größer als im Feld gezeichnet.
  return (
    <svg className="wn-tally" width={width * 1.15} height={34.5} viewBox={`0 0 ${width} 30`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const left = Math.floor(i / 5) * 52
        const place = i % 5
        // Jeder Strich sitzt etwas anders, wie von Hand.
        const lean = [-2, 1.5, -0.5, 2.5][place] ?? 0
        return (
          <g
            key={i}
            transform={
              place === 4
                ? `translate(${left + 40} 1) rotate(62 4 8) scale(1 1.36)`
                : `translate(${left + place * 9.5} ${[0, 0.8, -0.4, 0.5][place]}) rotate(${lean} 6 15)`
            }
          >
            <path d={TALLY} fill="currentColor" />
          </g>
        )
      })}
    </svg>
  )
}
