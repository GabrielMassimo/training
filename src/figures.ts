// Gezeichnete Figuren zu den Kraftübungen.
//
// Jede Übung ist eine kleine Funktion: Sie bekommt die Zeichnung (`scene`) und den Stand der
// Bewegung (t: 0 = Anfang der Wiederholung, 1 = Umkehrpunkt) und stellt Mensch und Geräte hinein.
// Umrisse, Licht, Schraffur, Hände, Falten und die leuchtenden Muskeln entstehen von selbst.
//
//   src/figures/upper.ts, lower.ts  die Übungen
//   src/figures/body.ts             der Mensch: Skelett, Körperformen, Muskeln
//   src/figures/gear.ts             Bausteine für Geräte
//   src/figures/ink.ts              der Zeichenstift: Kontur, Licht und Schatten, Schraffur, Töne
//   src/figures/space.ts            Punkte, Winkel, Blick
//   src/figures/scene.ts            Reihenfolge von hinten nach vorn (`LAYER`)
//   src/figures/flat.ts             Rechenhilfen für die Dehnfiguren
//
// --- Eine neue Übung in fünf Schritten ---
//
// 1. Eintrag in upper.ts oder lower.ts unter der Kennung aus src/catalog.ts. Die leuchtenden
//    Muskeln kommen aus src/muscles.ts (`main`), dort muss die Übung stehen.
//
//      'kreuzheben-leicht': {
//        view: [-36, 9],        // Blick: 0 = von der Seite, 90 = von vorn, −90 = von hinten. Dann von oben.
//        still: 0.8,            // Standbild für die Listen: der Augenblick, an dem man die Übung erkennt
//        lowerFirst: true,      // nur, wenn sie mit dem Ablassen beginnt (Kniebeugen, Liegestütze, Dips)
//        draw: (s, t) => {
//          const hip: V3 = [mix(0, -20, t), mix(92, 80, t), 0]
//          const trunk = { hip, lean: mix(88, 35, t) }
//          const bar = onTrunk(trunk, 47, 0)  // Stelle am Rumpf, hier die Schultern
//          person(s, {
//            ...trunk,
//            arms: { hand: [bar[0], bar[1] - 58, 27], elbow: [-1, 0, 0.2] },
//            legs: { ankle: [0, 8, 13] },
//          })
//          ground(s, 2, 40)
//          barbell(s, LAYER.nearLeg + 3, [bar[0], bar[1] - 58, 0], { farLayer: LAYER.farArm - 2 })
//        },
//      },
//
// 2. Maße in Zentimetern: x nach vorn, y nach oben (Boden = 0), z zur rechten Seite der Figur.
//    Der Mensch ist 180 groß, im Stand liegt die Hüfte auf STAND (93). Ein Fußgelenk am Boden hat
//    y = 8. Der Oberkörper misst 47 bis zu den Schultern, ein gestreckter Arm 61 bis zur Faust, ein
//    gestrecktes Bein 85. Über der Sitzfläche liegt die Hüfte um SEAT, über einer Bank um BACK.
// 3. Hände und Füße bekommen feste Orte, Ellenbogen und Knie rechnet die Figur aus. `elbow` und
//    `knee` nennen nur die Richtung, in die das Gelenk ausweicht. Was sich nicht bewegen darf (Füße
//    am Boden, Hände an der Bank), bekommt einen Ort ohne t. Eine Angabe für einen Arm oder ein Bein
//    gilt gespiegelt auch für die andere Seite, sonst beide einzeln als Liste [rechts, links].
// 4. Geräte liegen auf Ebenen. Was in den Händen liegt, kommt auf `LAYER.nearArm + LAYER.held`,
//    auf der abgewandten Seite `LAYER.farArm + LAYER.held`. Was hinter allem steht: `LAYER.back`.
//    `lap: true` gehört dazu, wenn die Oberschenkel vor dem Bauch liegen: in der Hocke, vorgebeugt
//    oder im Liegen, wenn man eher von den Füßen her schaut. Sonst fällt das T-Shirt über die Hose.
// 5. Ansehen: http://localhost:5173/entwuerfe/labor/figuren/index.html?ids=<Kennung>&ts=0,.5,1&size=300
//    und dasselbe mit size=40. Steht die Figur richtig? Greifen die Hände? Verdeckt nichts die
//    Stelle, um die es geht? Meistens hilft ein anderer Blickwinkel, mit &blick=40,12 lässt er
//    sich ausprobieren. Springt etwas in der Bewegung, wechselt meistens eine Ebene mittendrin.

import type { Exercise } from './figures/exercise'
import { Pen, mixPalette, type Inks, type Palette, type Rgb } from './figures/ink'
import { LOWER_BODY } from './figures/lower'
import { NEW_A } from './figures/neu-a'
import { NEW_B } from './figures/neu-b'
import { Scene } from './figures/scene'
import { mix as between, viewFrom } from './figures/space'
import { UPPER_BODY } from './figures/upper'
import { workOf } from './muscles'

export { at, limb, mix, mixPt, type Pt } from './figures/flat'

/** Unter dieser Höhe in Punkten wird vereinfacht gezeichnet: kräftigere Glieder, keine Schraffur. */
const SMALL = 64

/** Eine Wiederholung wie im Training: zügig heben, kurz halten, langsam ablassen, kurz sammeln */
const LIFT_MS = 1000
const HOLD_MS = 380
const LOWER_MS = 1950
const REST_MS = 420
const REP_MS = LIFT_MS + HOLD_MS + LOWER_MS + REST_MS

/** Ein Augenblick der Übung */
export interface Moment {
  /** Stand der Bewegung, 0 bis 1 */
  t: number
  /** Wie stark die Muskeln angespannt sind, 0 bis 1 */
  effort: number
  /** 0 = ausgeatmet, 1 = eingeatmet */
  breath: number
}

export interface Figure {
  /** Das Standbild */
  still: Moment
  /** Der Augenblick nach so vielen Millisekunden. Bei 0 beginnt die Bewegung genau im Standbild. */
  momentAt: (ms: number) => Moment
  /** Zeichnet die Figur, width und height in Punkten auf dem Bildschirm */
  paint: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    density: number,
    moment: Moment,
    inks: Inks,
  ) => void
}

/** Weicher Weg von 0 nach 1, ohne Ruck am Anfang und am Ende */
const glide = (n: number) => n * n * n * (n * (n * 6 - 15) + 10)

/** Wo die Wiederholung nach so vielen Millisekunden steht. Gehoben wird mit dem Ausatmen. */
function repAt(ms: number, lowerFirst: boolean): Moment {
  let left = ((ms % REP_MS) + REP_MS) % REP_MS
  // 0 = Gewicht unten, 1 = Gewicht oben
  const moment = (up: number, effort: number, breath: number): Moment => ({
    t: lowerFirst ? 1 - up : up,
    effort,
    breath,
  })
  const lift = (): Moment => {
    const n = glide(left / LIFT_MS)
    return moment(n, lowerFirst ? between(0.9, 0.45, n) + 0.3 * Math.sin(Math.PI * n) : between(0.45, 1, n), 1 - n)
  }
  const lower = (): Moment => {
    const n = glide(left / LOWER_MS)
    return moment(1 - n, lowerFirst ? between(0.45, 0.9, n) : between(1, 0.45, n), n)
  }
  // Beginnt die Übung mit dem Ablassen, kommt das Sammeln oben statt unten.
  const parts: [number, () => Moment][] = lowerFirst
    ? [
        [LOWER_MS, lower],
        [HOLD_MS, () => moment(0, 0.9, 1)],
        [LIFT_MS, lift],
        [REST_MS, () => moment(1, 0.45, 0)],
      ]
    : [
        [LIFT_MS, lift],
        [HOLD_MS, () => moment(1, 1, 0)],
        [LOWER_MS, lower],
        [REST_MS, () => moment(0, 0.45, 1)],
      ]
  for (const [length, part] of parts) {
    if (left < length) return part()
    left -= length
  }
  return parts[0][1]()
}

/** Grenzen der Zeichnung in Zentimetern */
type Box = Pen['box']

function build(id: string, exercise: Exercise): Figure {
  const view = viewFrom(...exercise.view)
  const lowerFirst = exercise.lowerFirst ?? false
  const muscles = workOf(id)?.main ?? []
  const palettes = new Map<boolean, Palette>()
  const boxes = new Map<boolean, Box>()

  // Der erste Abschnitt führt von 0 nach 1. Darin liegt der Augenblick des Standbilds.
  let start = 0
  let end = lowerFirst ? LOWER_MS : LIFT_MS
  for (let i = 0; i < 24; i += 1) {
    const middle = (start + end) / 2
    if (repAt(middle, lowerFirst).t < exercise.still) start = middle
    else end = middle
  }
  const still = repAt(start, lowerFirst)

  const compose = (pen: Pen, moment: Moment) => {
    const scene = new Scene(pen, { muscles, effort: moment.effort }, moment.breath)
    exercise.draw(scene, moment.t)
    scene.draw()
  }

  /** So viel Platz braucht die Figur. Bewegt sie sich, zählt der ganze Weg, sonst nur das Standbild. */
  const boxFor = (tones: Palette, small: boolean): Box => {
    let box = boxes.get(small)
    if (box) return box
    box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
    for (const t of small ? [still.t] : [0, 0.25, 0.5, 0.75, 1]) {
      const pen = new Pen(view, tones, 1.2, small, null)
      compose(pen, { t, effort: 0, breath: 0.5 })
      box.left = Math.min(box.left, pen.box.left)
      box.right = Math.max(box.right, pen.box.right)
      box.top = Math.min(box.top, pen.box.top)
      box.bottom = Math.max(box.bottom, pen.box.bottom)
    }
    boxes.set(small, box)
    return box
  }

  return {
    still,
    momentAt: (ms) => repAt(start + ms, lowerFirst),
    paint: (ctx, width, height, density, moment, inks) => {
      const small = height < SMALL
      let tones = palettes.get(small)
      if (!tones) palettes.set(small, (tones = mixPalette(inks, small)))
      const box = boxFor(tones, small)
      const margin = small ? 0.75 : 2
      const scale = Math.min(
        (width - 2 * margin) / (box.right - box.left),
        (height - 2 * margin) / (box.bottom - box.top),
      )
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
      ctx.setTransform(
        scale * density,
        0,
        0,
        scale * density,
        (width / 2 - ((box.left + box.right) / 2) * scale) * density,
        (height / 2 - ((box.top + box.bottom) / 2) * scale) * density,
      )
      compose(new Pen(view, tones, 1 / scale, small, ctx), moment)
    },
  }
}

const EXERCISES: Record<string, Exercise> = { ...UPPER_BODY, ...LOWER_BODY, ...NEW_A, ...NEW_B }

/** Kennungen aller Übungen mit einer Figur */
export const FIGURE_IDS = Object.keys(EXERCISES)

const built = new Map<string, Figure>()

/** Die Figur zu einer Übung. Eigene Übungen haben keine. */
export function figureFor(id: string): Figure | null {
  const exercise = EXERCISES[id]
  if (!exercise) return null
  let figure = built.get(id)
  if (!figure) built.set(id, (figure = build(id, exercise)))
  return figure
}

let read: Inks | null = null

/** Die Farben aus dem Design (src/walnut.css), einmal gelesen. element muss im Bereich `.wn` liegen. */
export function inksOf(element: Element): Inks {
  if (read) return read
  const style = getComputedStyle(element)
  const color = (name: string): Rgb => {
    const hex = style.getPropertyValue(name).trim()
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
  }
  read = {
    paper: color('--wn-cream'),
    ivory: color('--wn-ivory'),
    ink: color('--wn-pencil'),
    warm: color('--wn-skin'),
    glow: color('--wn-glow'),
  }
  return read
}
