/**
 * Die Hügel der Startseite: Statt feiner Trennlinien liegen zwischen den Bereichen sanfte Ketten,
 * die nach unten in Dunst auslaufen. Sie sind nur Hintergrund und haben eine feste Höhe. Ein Bereich
 * darf deshalb beliebig wachsen, auch wenn eine Angabe umbricht.
 *
 * Die Farben stehen in src/walnut.css (`--wn-hill-…`). Zwischen den Bereichen liegt hinten ein heller
 * Ton und vorn Sand oder Salbei. Am Fuß des Fotos ist es umgekehrt: hinten dunkel, vorn hell, damit das
 * Bild in die Seite übergeht.
 */

interface Ridge {
  /** Legt die Form fest: Jede Kette bekommt eine eigene Zahl. */
  seed: number
  /** Wie viele Kuppen auf die Breite kommen, ungefähr */
  span: number
  /** Höchste und tiefste Stelle des Kamms, von oben gemessen */
  top: number
  low: number
  /** Nach so vielen Punkten ist der Ton im Dunst verschwunden. */
  deep: number
  tone: string
  /** Farbe im Dunst, sonst die Farbe der Seite */
  mist?: string
}

const FAR = 'var(--wn-hill-far)'
const SAND = 'var(--wn-hill-sand)'
const SAGE = 'var(--wn-hill-sage)'
const CREAM = 'var(--wn-cream)'

const pair = (back: [number, number], front: [number, number], tone: string): Ridge[] => [
  { seed: back[0], span: back[1], top: 3, low: 24, deep: 50, tone: FAR },
  { seed: front[0], span: front[1], top: 11, low: 34, deep: 74, tone },
]

const PLACES = {
  /** Fuß des Fotos: Hier geht das Bild in die Seite über. Links tief, damit die Anzahl der Übungen Luft hat. */
  photo: [
    { seed: 1992, span: 2, top: 74, low: 101, deep: 40, tone: 'var(--wn-hill-near)', mist: SAND },
    { seed: 1740, span: 2.8, top: 91, low: 110, deep: 28, tone: SAND, mist: FAR },
    { seed: 860, span: 2.6, top: 105, low: 117, deep: 14, tone: FAR },
  ],
  other: pair([756, 2.2], [353, 2.6], SAND),
  week: pair([340, 2.2], [808, 2.6], SAGE),
  stretch: pair([626, 3], [704, 3.4], SAGE),
  breath: pair([1152, 2], [483, 3.4], SAGE),
  weight: pair([270, 2.2], [717, 2.2], SAND),
  recent: pair([457, 3.4], [587, 2.6], SAND),
} satisfies Record<string, Ridge[]>

export type HillPlace = keyof typeof PLACES

const WIDTH = 402
const height = (place: HillPlace) => (place === 'photo' ? 120 : 150)

/** Zufall mit festem Anfang: Jede Kette sieht immer gleich aus. */
function hash(x: number, seed: number) {
  let v = (Math.imul(x, 0x9e3779b1) + Math.imul(seed, 0x85ebca77)) >>> 0
  v = Math.imul(v ^ (v >>> 16), 0x7feb352d) >>> 0
  v = Math.imul(v ^ (v >>> 15), 0x846ca68b) >>> 0
  return ((v ^ (v >>> 16)) >>> 0) / 2 ** 32
}

function noise(x: number, seed: number) {
  const i = Math.floor(x)
  const f = x - i
  const t = f * f * f * (f * (f * 6 - 15) + 10)
  return hash(i, seed) * (1 - t) + hash(i + 1, seed) * t
}

/** Höhe des Kamms: große Kuppen, darauf immer feinere Unebenheiten */
function ridge(x: number, seed: number) {
  const h = noise(x, seed) * 0.62 + noise(x * 2.17 + 3.1, seed + 11) * 0.25
  const fine =
    noise(x * 4.6 + 1.7, seed + 23) * 0.13 +
    noise(x * 10.3 + 5.3, seed + 37) * 0.055 +
    noise(x * 23 + 2.9, seed + 41) * 0.022
  return h + 0.3 * (0.35 + h) * fine
}

function outline({ seed, span, top, low }: Ridge, bottom: number) {
  const xs = Array.from({ length: (WIDTH + 8) / 2 + 1 }, (_, i) => i * 2 - 4)
  const ys = xs.map((x) => -ridge(1.3 + (x / WIDTH) * span, seed))
  const min = Math.min(...ys)
  const scale = (low - top) / (Math.max(...ys) - min)
  const line = xs.map((x, i) => `${x} ${(top + (ys[i] - min) * scale).toFixed(1)}`)
  return `M${line.join('L')}L${WIDTH + 4} ${bottom}L-4 ${bottom}Z`
}

/** Die Formen ändern sich nie, deshalb werden sie einmal beim Laden berechnet. */
const SHAPES = Object.fromEntries(
  Object.entries(PLACES).map(([place, ridges]) => [
    place,
    ridges.map((r) => outline(r, height(place as HillPlace) + 2)),
  ]),
) as Record<HillPlace, string[]>

/** So verschwindet der Ton im Dunst: erst schnell, dann langsam */
const FADE = [0, 0.12, 0.28, 0.46, 0.66, 0.84, 1]

export function Hills({ place }: { place: HillPlace }) {
  const ridges: Ridge[] = PLACES[place]
  return (
    <svg
      className="wn-hills"
      viewBox={`0 0 ${WIDTH} ${height(place)}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {ridges.map(({ seed, top, deep, tone, mist = CREAM }, i) => {
        const id = `hills-${place}-${i}`
        return (
          <g key={seed}>
            <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={top} y2={top + deep}>
              {FADE.map((t) => (
                <stop key={t} offset={t} style={{ stopColor: tone }} stopOpacity={(1 - t) ** 1.7} />
              ))}
            </linearGradient>
            {/* Erst deckend der Dunst, damit die Kette dahinter nicht durchscheint, darauf der Ton */}
            <path d={SHAPES[place][i]} style={{ fill: mist }} />
            <path d={SHAPES[place][i]} fill={`url(#${id})`} />
          </g>
        )
      })}
    </svg>
  )
}
