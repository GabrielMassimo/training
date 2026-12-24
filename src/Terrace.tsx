import { useEffect, useState, type ReactNode } from 'react'
import type { Daytime } from './breathing'
import { ridgeLine } from './Hills'

/*
 * Die Terrasse am See, auf der der Baum steht. Hinten liegt ein vorgerechnetes Bild (Himmel, Berge, Ufer, See),
 * davor die steinerne Brüstung, beide aus scripts/make-terrace.mjs. Dazwischen wandert Dunst, nachts funkeln ein
 * paar Sterne. Den Fuß bilden zwei Hügelkämme in der Form der Startseite (src/Hills.tsx).
 *
 * Alle Maße gelten vom unteren Rand aus: Ist das Feld niedriger, fehlt oben ein Stück Himmel, die Brüstung bleibt,
 * wo sie ist. Die Farben stehen in src/walnut.css.
 */

type Season = 'gruen' | 'herbst' | 'winter'

const PICTURES = import.meta.glob<string>('./images/terrasse/*.webp', { eager: true, import: 'default', query: '?url' })
const pictureOf = (part: 'ferne' | 'stein', daytime: Daytime, season: Season) =>
  PICTURES[`./images/terrasse/${part}-${daytime}-${season}.webp`]

/** Dieselben Monate wie beim Baum: Schnee von Dezember bis Februar, Kupfer im Oktober und November */
const seasonOf = (month: number): Season =>
  month === 12 || month <= 2 ? 'winter' : month >= 10 ? 'herbst' : 'gruen'

/** Größe des Bildes, für das alle Maße gelten */
const WIDE = 402
const FAR_HIGH = 340

/** Ein paar Sterne funkeln, die übrigen stehen im Bild: Ort in Punkten und Beginn in Sekunden */
const STARS = [
  [52, 92, 0],
  [231, 84, -3],
  [148, 72, -5],
  [28, 138, -1.5],
  [262, 106, -6],
  [96, 122, -4],
]

/** Licht der Sonne oder des Mondes, das sich als Hauch auch vor den Baum legt: Mitte, Reichweite, Verlauf */
const GLOW: Record<Daytime, { x: number; y: number; r: number; stops: [at: number, much: number][] }> = {
  dawn: { x: 335, y: 167, r: 220, stops: [[0, 0.24], [0.2, 0.15], [0.4, 0.085], [0.7, 0.025], [1, 0]] },
  day: { x: 0, y: 40, r: 300, stops: [[0, 0.14], [0.5, 0.05], [1, 0]] },
  // Der Mond selbst bleibt frei, sonst würde er grau.
  night: { x: 335, y: 122, r: 170, stops: [[0, 0], [0.147, 0], [0.165, 0.13], [0.45, 0.05], [1, 0]] },
}

/** Die beiden Kämme am Fuß. Sie bleiben unter der Schrift. */
const FOOT_HIGH = 92
const FOOT = [
  { path: ridgeLine({ seed: 95, span: 2.8, top: 25, low: 39 }, FOOT_HIGH), top: 25, deep: 20 },
  { path: ridgeLine({ seed: 83, span: 2.6, top: 34, low: 47 }, FOOT_HIGH), top: 34, deep: 34 },
]
const FADE = [0, 0.12, 0.28, 0.46, 0.66, 0.84, 1]

/** Eine Zeichenfläche, die genauso beschnitten wird wie das Bild der Ferne */
function Layer({ children }: { children: ReactNode }) {
  return (
    <svg className="wn-ter-layer" viewBox={`0 0 ${WIDE} ${FAR_HIGH}`} preserveAspectRatio="xMidYMax slice">
      {children}
    </svg>
  )
}

function Behind({ daytime, season }: { daytime: Daytime; season: Season }) {
  return (
    <>
      <div className="wn-ter-view">
        <img className="wn-ter-far" src={pictureOf('ferne', daytime, season)} alt="" />
        {daytime === 'night' && (
          <Layer>
            <radialGradient id="ter-star">
              <stop offset="0.3" stopColor="var(--wn-ivory)" />
              <stop offset="1" stopColor="var(--wn-ivory)" stopOpacity="0" />
            </radialGradient>
            {STARS.map(([x, y, s]) => (
              <circle key={x} className="wn-ter-star" cx={x} cy={y} r="1.5" fill="url(#ter-star)" style={{ animationDelay: `${s}s` }} />
            ))}
          </Layer>
        )}
        <div className="wn-ter-mist is-far" />
        <div className="wn-ter-mist is-lake" />
        <img className="wn-ter-stone" src={pictureOf('stein', daytime, season)} alt="" />
        <div className="wn-ter-grain" />
      </div>
      <svg className="wn-ter-foot" viewBox={`0 0 ${WIDE} ${FOOT_HIGH}`} preserveAspectRatio="none">
        {FOOT.map(({ path, top, deep }, i) => (
          <g key={top} className={i === 0 ? 'is-back' : 'is-front'}>
            <linearGradient id={`ter-foot-${daytime}-${i}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={top} y2={top + deep}>
              {FADE.map((t) => (
                <stop key={t} offset={t} stopOpacity={(1 - t) ** 1.7} />
              ))}
            </linearGradient>
            <path d={path} />
            <path d={path} fill={`url(#ter-foot-${daytime}-${i})`} />
          </g>
        ))}
      </svg>
    </>
  )
}

/** Vor dem Baum liegt nur das Licht: Er steht auf der Terrasse, der Dunst bleibt draußen über dem See. */
function Glow({ daytime }: { daytime: Daytime }) {
  const { x, y, r, stops } = GLOW[daytime]
  return (
    <Layer>
      <radialGradient id={`ter-glow-${daytime}`} gradientUnits="userSpaceOnUse" cx={x} cy={y} r={r}>
        {stops.map(([at, much]) => (
          <stop key={at} offset={at} style={{ stopColor: 'var(--ter-glow)' }} stopOpacity={much} />
        ))}
      </radialGradient>
      <circle cx={x} cy={y} r={r} fill={`url(#ter-glow-${daytime})`} />
    </Layer>
  )
}

/** So lange blendet das neue Licht über das alte. Steht auch in src/walnut.css (`.is-next`). */
const BLEND_MS = 1600

interface Props {
  daytime: Daytime
  /** 1 bis 12, ohne Angabe der heutige Monat */
  month?: number
  /** Der Baum. Er steht zwischen Ferne und Licht. */
  children?: ReactNode
}

/** Füllt seinen Rahmen. Wechselt die Tageszeit, blendet das neue Licht weich über das alte. */
export function Terrace({ daytime, month = new Date().getMonth() + 1, children }: Props) {
  const season = seasonOf(month)
  const [before, setBefore] = useState(daytime)
  useEffect(() => {
    if (before === daytime) return
    const timer = window.setTimeout(() => setBefore(daytime), BLEND_MS)
    return () => window.clearTimeout(timer)
  }, [before, daytime])
  const shown = before === daytime ? [daytime] : [before, daytime]

  return (
    <div className="wn-ter">
      {shown.map((time, i) => (
        <div key={`${time}-${season}`} className={`wn-ter-part is-${time}${i > 0 ? ' is-next' : ''}`} aria-hidden="true">
          <Behind daytime={time} season={season} />
        </div>
      ))}
      <div className={`wn-ter-tree is-${daytime}`}>{children}</div>
      <div className="wn-ter-part wn-ter-front" aria-hidden="true">
        {shown.map((time, i) => (
          <div key={time} className={`wn-ter-part is-${time}${i > 0 ? ' is-next' : ''}`}>
            <Glow daytime={time} />
          </div>
        ))}
      </div>
    </div>
  )
}
