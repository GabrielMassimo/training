import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Daytime } from './breathing'
import { ridgeLine } from './Hills'

/*
 * Die Terrasse am See, auf der der Baum steht. Sie besteht aus vorgerechneten Bildern (scripts/make-terrace.mjs):
 * hinten der Himmel, davor Sonne oder Mond, die Berge mit Ufer und See, vorn die steinerne Brüstung. Darauf liegen
 * im Winter Schnee, im Herbst Laub und im Frühling Blüten. Den Fuß bilden drei Hügelkämme in der Form der
 * Startseite (src/Hills.tsx).
 *
 * Was sich bewegt (Dunst, Glanz auf dem Wasser, Sterne, Rauch, Flocken und Blätter), bewegt sich nur mit `transform`
 * und `opacity`. Maße, Farben und Abläufe stehen in src/walnut.css (`.wn-ter…`).
 */

type Season = 'fruehling' | 'gruen' | 'herbst' | 'winter'

const PICTURES = import.meta.glob<string>('./images/terrasse/*.webp', { eager: true, import: 'default', query: '?url' })
const picture = (name: string) => PICTURES[`./images/terrasse/${name}.webp`]

/** Dieselben Monate wie beim Baum: Schnee von Dezember bis Februar, Blüten im März und April, Laub im Oktober und November */
const seasonOf = (month: number): Season =>
  month === 12 || month <= 2 ? 'winter' : month <= 4 ? 'fruehling' : month >= 10 ? 'herbst' : 'gruen'

/** Was auf der Brüstung liegt */
const ON_STONE = { fruehling: 'blueten', gruen: null, herbst: 'laub', winter: 'schnee' } as const

interface Light {
  daytime: Daytime
  season: Season
}

/** Die Bilder zu einem Licht, von hinten nach vorn */
function picturesOf({ daytime, season }: Light) {
  const on = ON_STONE[season]
  return {
    sky: picture(`himmel-${daytime}`),
    disc: daytime === 'day' ? null : picture(`licht-${daytime}`),
    land: picture(`land-${daytime}-${season}`),
    stone: picture(`stein-${daytime}`),
    onStone: on && picture(`${on}-${daytime}`),
  }
}

/** Länger wartet das neue Licht nicht: Der Baum davor hat dann schon seine Farben. */
const PATIENCE_MS = 3000

/** Fertig, sobald alles geladen ist. Fehlt ein Bild, geht es ohne weiter: Dahinter liegt eine ruhige Fläche. */
const loadAll = (light: Light) =>
  Promise.race([
    new Promise((ready) => window.setTimeout(ready, PATIENCE_MS)),
    Promise.all(
      Object.values(picturesOf(light)).map((src) => {
        if (!src) return
        const image = new Image()
        image.src = src
        return image.decode().catch(() => {})
      }),
    ),
  ])

/** Sterne, die funkeln, die übrigen stehen im Bild: Ort in Prozent der Breite und Punkten ab Datum, Größe, Beginn */
const STARS = [
  [13, 62, 5, 0],
  [57.5, 24, 6, -3],
  [37, 74, 4, -5],
  [68, 78, 5, -1.5],
  [24, 98, 4, -6],
  [50, 112, 4, -4],
]

/** Was in der Luft ist, neben den Flocken im Winter: Ort in Prozent der Breite, Dauer und Beginn in Sekunden */
const DRIFTING: Partial<Record<Season, { path: string; pieces: [x: number, lasts: number, from: number, size: number][] }>> = {
  fruehling: {
    path: 'M5 9.4C2.6 7.6 1 5.6 1.4 3.2 1.7 1.4 3.6.8 5 2 6.4.8 8.3 1.4 8.6 3.2 9 5.6 7.4 7.6 5 9.4Z',
    pieces: [
      [66, 27, -4, 6],
      [92, 34, -19, 5],
      [40, 41, -30, 5],
    ],
  },
  herbst: { path: 'M.6 7.2C2 3.4 5 1.4 9.6 1 9 5 6.6 8.2 2.4 8.2L.5 9.6Z', pieces: [[84, 44, -9, 8]] },
}

/** Die drei Kämme am Fuß, von hinten nach vorn: Sie führen vom Stein in den Ton der Seite. */
const FOOT_HIGH = 100
const FOOT = [
  { path: ridgeLine({ seed: 95, span: 2.8, top: 25, low: 38 }, FOOT_HIGH), top: 25, deep: 26 },
  { path: ridgeLine({ seed: 340, span: 2.4, top: 33, low: 46 }, FOOT_HIGH), top: 33, deep: 28 },
  { path: ridgeLine({ seed: 83, span: 2.6, top: 42, low: 53 }, FOOT_HIGH), top: 42, deep: 40 },
]
const FADE = [0, 0.12, 0.28, 0.46, 0.66, 0.84, 1]

function Foot({ id }: { id: string }) {
  return (
    <svg className="wn-ter-foot" viewBox={`0 0 402 ${FOOT_HIGH}`} preserveAspectRatio="none">
      {FOOT.map(({ path, top, deep }, i) => (
        <g key={top} className={`is-${i + 1}`}>
          <linearGradient id={`ter-foot-${id}-${i}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={top} y2={top + deep}>
            {FADE.map((t) => (
              <stop key={t} offset={t} stopOpacity={(1 - t) ** 1.6} />
            ))}
          </linearGradient>
          <path d={path} />
          <path d={path} fill={`url(#ter-foot-${id}-${i})`} />
        </g>
      ))}
    </svg>
  )
}

const after = (seconds: number): CSSProperties => ({ animationDelay: `${seconds}s` })

/** Fehlt ein Bild, zeigt der Browser sonst einen Rahmen. */
const Picture = ({ src, name }: { src: string; name?: string }) => (
  <img className={name} src={src} alt="" onError={(event) => (event.currentTarget.style.visibility = 'hidden')} />
)

function Behind({ light }: { light: Light }) {
  const { daytime, season } = light
  const { sky, disc, land, stone, onStone } = picturesOf(light)
  const drifting = DRIFTING[season]
  return (
    <>
      <div className="wn-ter-view">
        <div className="wn-ter-heaven">
          <Picture name="wn-ter-sky" src={sky} />
          {daytime === 'night' &&
            STARS.map(([x, y, size, from]) => (
              <i key={x} className="wn-ter-star" style={{ left: `${x}%`, width: size, height: size, '--y': `${y}px`, ...after(from) } as CSSProperties} />
            ))}
          {disc && <Picture name="wn-ter-disc" src={disc} />}
        </div>
        <div className="wn-ter-far">
          <Picture src={land} />
          <i className="wn-ter-glint is-one" />
          <i className="wn-ter-glint is-two" />
          <i className="wn-ter-smoke" />
          <i className="wn-ter-smoke is-late" />
          <i className="wn-ter-mist is-far" />
          <i className="wn-ter-mist is-lake" />
        </div>
        {season === 'winter' && (
          <div className="wn-ter-air">
            <i className="wn-ter-snow is-far" />
            <i className="wn-ter-snow" />
          </div>
        )}
        <Picture name="wn-ter-stone" src={stone} />
        {onStone && <Picture name="wn-ter-stone is-on" src={onStone} />}
        <div className="wn-ter-grain" />
      </div>
      {drifting?.pieces.map(([x, lasts, from, size]) => (
        <i key={x} className="wn-ter-drift" style={{ left: `${x}%`, animationDuration: `${lasts}s`, ...after(from) }}>
          <svg viewBox="0 0 10 10" width={size} height={size}>
            <path className={`is-${season}`} d={drifting.path} />
          </svg>
        </i>
      ))}
      <Foot id={`${daytime}-${season}`} />
    </>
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

/**
 * Füllt seinen Rahmen. Wechselt die Tageszeit, lädt das neue Licht erst fertig und blendet dann weich über das alte.
 * Alles, was sich bewegt, hält an, solange die Terrasse nicht zu sehen ist.
 */
export function Terrace({ daytime, month = new Date().getMonth() + 1, children }: Props) {
  const season = seasonOf(month)
  const [shown, setShown] = useState<Light[]>([{ daytime, season }])
  const [loaded, setLoaded] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let timer = 0
    let current = true
    const next = { daytime, season }
    void loadAll(next).then(() => {
      if (!current) return
      setLoaded(true)
      setShown((now) => {
        const top = now[now.length - 1]
        return top.daytime === daytime && top.season === season ? now : [...now, next]
      })
      timer = window.setTimeout(() => setShown((now) => now.slice(-1)), BLEND_MS)
    })
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [daytime, season])

  useEffect(() => {
    const element = root.current
    if (!element) return
    const watch = new IntersectionObserver(([entry]) => element.toggleAttribute('data-away', !entry.isIntersecting))
    watch.observe(element)
    return () => watch.disconnect()
  }, [])

  const parts = shown.map((light, i) => ({
    light,
    key: `${light.daytime}-${light.season}`,
    name: `wn-ter-part is-${light.daytime}${i > 0 ? ' is-next' : ''}${i < shown.length - 1 ? ' is-past' : ''}`,
  }))

  return (
    // Die Nacht steht auch hier außen: Danach richtet sich die Farbe der Schrift (src/walnut.css, `.wn-hero`).
    <div className={`wn-ter${loaded ? ' is-loaded' : ''}${shown[shown.length - 1].daytime === 'night' ? ' is-night' : ''}`} ref={root}>
      {parts.map(({ light, key, name }) => (
        <div key={key} className={name} aria-hidden="true">
          <Behind light={light} />
        </div>
      ))}
      <div className={`wn-ter-tree is-${daytime}`}>{children}</div>
      {/* Vor dem Baum liegt nur ein Hauch Licht: Er steht auf der Terrasse, der Dunst bleibt draußen über dem See. */}
      <div className="wn-ter-part wn-ter-front" aria-hidden="true">
        {parts.map(({ key, name }) => (
          <div key={key} className={name}>
            <i className="wn-ter-glow" />
          </div>
        ))}
      </div>
    </div>
  )
}
