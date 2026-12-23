import type { Part } from './breathSound'

/*
 * Die Atemübungen. Name und Zählzeiten folgen dem Buch „Breath – Atem" von James Nestor.
 * Sie stehen fest hier und lassen sich in der App nicht ändern.
 */

/** Die vier Abschnitte eines Atemzugs, immer in dieser Reihenfolge. `hear` = woran man ihn mit geschlossenen Augen erkennt */
export const PHASES: { word: string; short: string; part: Exclude<Part, 'before'>; hear: string }[] = [
  { word: 'Einatmen', short: 'ein', part: 'in', hear: 'Du hörst: Der Klang schwillt an' },
  { word: 'Halten', short: 'halten', part: 'full', hear: 'Du hörst: Der Klang bleibt ruhig stehen' },
  { word: 'Ausatmen', short: 'aus', part: 'out', hear: 'Du hörst: eine Klangschale, dann wird es leiser' },
  { word: 'Halten', short: 'halten', part: 'empty', hear: 'Du hörst: einen tiefen Ton, dann wird es still' },
]

export interface Breath {
  id: string
  name: string
  /** Wofür die Übung gedacht ist */
  when: string
  /** Sekunden für Einatmen, Halten, Ausatmen, Halten. 0 = der Abschnitt entfällt. */
  beat: [number, number, number, number]
  rounds: number
  tip: string
  /** true = zum Einschlafen: Der Klang ist leiser und dunkler. Ob das Bild dunkel ist, bestimmt die Uhr. */
  bedtime?: boolean
}

/** Tageszeit im Bild: Sonnenaufgang, heller Tag oder Nacht mit Vollmond */
export type Daytime = 'dawn' | 'day' | 'night'

/** Ab diesen Stunden beginnen Sonnenaufgang, Tag und Nacht. Sie gelten das ganze Jahr. */
const DAWN_HOUR = 5
const DAY_HOUR = 10
const NIGHT_HOUR = 18

/** Welche Tageszeit das Bild zu diesem Zeitpunkt zeigt */
export function daytimeAt(ms: number): Daytime {
  const hour = new Date(ms).getHours()
  if (hour < DAWN_HOUR || hour >= NIGHT_HOUR) return 'night'
  return hour < DAY_HOUR ? 'dawn' : 'day'
}

export const BREATHS: Breath[] = [
  {
    id: 'atem-box',
    name: 'Box-Atmung',
    when: 'Vor dem Training',
    beat: [4, 4, 4, 4],
    rounds: 8,
    tip: 'Macht ruhig und wach. Durch die Nase ein und aus.',
  },
  {
    id: 'atem-ruhig',
    name: 'Ruhiger Takt',
    when: 'Zwischendurch',
    beat: [5.5, 0, 5.5, 0],
    rounds: 11,
    tip: 'Leise und tief in den Bauch, durch die Nase ein und aus.',
  },
  {
    id: 'atem-lang',
    name: 'Langes Ausatmen',
    when: 'Vor dem Schlafen',
    beat: [4, 4, 6, 2],
    rounds: 8,
    tip: 'Lass beim Ausatmen Schultern und Kiefer los.',
    bedtime: true,
  },
  {
    id: 'atem-478',
    name: '4-7-8',
    when: 'Vor dem Schlafen',
    beat: [4, 7, 8, 0],
    rounds: 4,
    tip: 'Durch die Nase ein, durch den Mund hörbar aus.',
    bedtime: true,
  },
]

/** Zeit, um es sich bequem zu machen, bevor der erste Atemzug beginnt */
export const BREATH_PREP_SECONDS = 4

/** Dauer eines Atemzugs in Sekunden */
const cycleSeconds = (breath: Breath) => breath.beat.reduce((sum, s) => sum + s, 0)

/** Dauer der ganzen Übung in Sekunden, ohne die Zeit davor */
export const breathSeconds = (breath: Breath) => cycleSeconds(breath) * breath.rounds

/** Dauer in ganzen Minuten, mindestens 1 */
export const breathMinutes = (breath: Breath) => Math.max(1, Math.round(breathSeconds(breath) / 60))

export interface BreathMoment {
  /** Atemzug, ab 0 gezählt */
  round: number
  /** Platz in PHASES */
  phase: number
  /** Sekunden seit Beginn des Abschnitts */
  into: number
  /** Wie viel vom Abschnitt vorbei ist, 0 bis 1 */
  share: number
  /** Wie weit der Kreis offen ist: 0 = ausgeatmet, 1 = eingeatmet */
  open: number
}

/** Was nach diesem Abschnitt kommt. Abschnitte ohne Dauer entfallen. null = Die Übung ist zu Ende. */
export function partAfter(breath: Breath, round: number, phase: number): Part | null {
  for (let next = phase + 1; next < 4; next++) if (breath.beat[next] > 0) return PHASES[next].part
  return round + 1 < breath.rounds ? 'in' : null
}

/** Wo die Übung nach so vielen Sekunden steht. null = Sie ist zu Ende. */
export function momentOf(breath: Breath, seconds: number): BreathMoment | null {
  if (seconds >= breathSeconds(breath)) return null
  const cycle = cycleSeconds(breath)
  const round = Math.floor(seconds / cycle)
  let into = seconds - round * cycle
  let phase = 0
  while (phase < 3 && into >= breath.beat[phase]) {
    into -= breath.beat[phase]
    phase += 1
  }
  // Der Atem beginnt und endet weich, in der Mitte fließt er am schnellsten.
  const share = Math.min(1, into / breath.beat[phase])
  const soft = (1 - Math.cos(Math.PI * share)) / 2
  return { round, phase, into, share, open: [soft, 1, 1 - soft, 0][phase] }
}
