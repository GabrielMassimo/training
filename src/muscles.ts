// Welche Muskeln eine Übung trainiert. Daraus entstehen die leuchtenden Stellen an den gezeichneten
// Figuren (src/figures.ts), die Figur in der Statistik (src/BodyStage.tsx) und die Angaben im Workout.
// Eigene Übungen haben keine Zuordnung und fehlen dort.

export type Muscle =
  | 'chest'
  | 'frontDelt'
  | 'sideDelt'
  | 'rearDelt'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'traps'
  | 'upperBack'
  | 'lats'
  | 'lowerBack'
  | 'abs'
  | 'obliques'
  | 'glutes'
  | 'quads'
  | 'hamstrings'
  | 'adductors'
  | 'abductors'
  | 'calves'

/** Körperbereiche, wie sie in der App stehen. Jeder fasst mehrere Muskeln zusammen. */
export type Region = 'chest' | 'back' | 'shoulders' | 'arms' | 'core' | 'glutes' | 'legs'

export const REGIONS: { id: Region; name: string; muscles: Muscle[] }[] = [
  { id: 'chest', name: 'Brust', muscles: ['chest'] },
  { id: 'back', name: 'Rücken', muscles: ['lats', 'upperBack', 'traps', 'lowerBack'] },
  { id: 'shoulders', name: 'Schultern', muscles: ['frontDelt', 'sideDelt', 'rearDelt'] },
  { id: 'arms', name: 'Arme', muscles: ['biceps', 'triceps', 'forearms'] },
  { id: 'core', name: 'Bauch', muscles: ['abs', 'obliques'] },
  { id: 'glutes', name: 'Gesäß', muscles: ['glutes', 'abductors'] },
  { id: 'legs', name: 'Beine', muscles: ['quads', 'hamstrings', 'adductors', 'calves'] },
]

/** Was eine Übung trainiert: erst die Muskeln, um die es geht, dann die, die mithelfen */
export interface Work {
  main: Muscle[]
  also: Muscle[]
}

const work = (main: Muscle[], also: Muscle[] = []): Work => ({ main, also })

const WORK: Record<string, Work> = {
  // Startübungen Oberkörper
  hyperextensions: work(['lowerBack'], ['glutes', 'hamstrings']),
  rueckenstrecker: work(['lowerBack']),
  'rudern-eng': work(['lats', 'upperBack'], ['biceps', 'rearDelt']),
  'reverse-butterfly': work(['rearDelt'], ['upperBack']),
  butterfly: work(['chest'], ['frontDelt']),
  schraegbankdruecken: work(['chest', 'frontDelt'], ['triceps']),
  bizepscurls: work(['biceps'], ['forearms']),
  trizepsdruecken: work(['triceps']),
  brustpresse: work(['chest'], ['triceps', 'frontDelt']),
  latzug: work(['lats'], ['biceps', 'upperBack']),
  // Startübungen Unterkörper
  beinpresse: work(['quads', 'glutes'], ['hamstrings', 'adductors']),
  beinstrecker: work(['quads']),
  beinbeuger: work(['hamstrings'], ['calves']),
  adduktoren: work(['adductors']),
  abduktoren: work(['abductors'], ['glutes']),
  wadenheben: work(['calves']),
  // Repertoire: Brust
  bankdruecken: work(['chest'], ['triceps', 'frontDelt']),
  liegestuetze: work(['chest'], ['triceps', 'frontDelt', 'abs']),
  dips: work(['triceps', 'chest'], ['frontDelt']),
  kurzhanteldruecken: work(['chest'], ['triceps', 'frontDelt']),
  'fliegende-kabel': work(['chest'], ['frontDelt']),
  // Rücken
  klimmzuege: work(['lats'], ['biceps', 'upperBack', 'forearms']),
  kurzhantelrudern: work(['lats', 'upperBack'], ['biceps', 'rearDelt']),
  langhantelrudern: work(['lats', 'upperBack'], ['biceps', 'rearDelt', 'lowerBack']),
  'latzug-eng': work(['lats'], ['biceps', 'upperBack']),
  'ueberzuege-kabel': work(['lats'], ['triceps', 'abs']),
  kreuzheben: work(['lowerBack', 'glutes', 'hamstrings'], ['quads', 'traps', 'forearms']),
  // Schultern
  schulterdruecken: work(['frontDelt', 'sideDelt'], ['triceps']),
  schulterpresse: work(['frontDelt', 'sideDelt'], ['triceps']),
  seitheben: work(['sideDelt'], ['traps']),
  'face-pulls': work(['rearDelt', 'upperBack'], ['traps']),
  schulterheben: work(['traps'], ['forearms']),
  // Arme
  hammercurls: work(['biceps', 'forearms']),
  scottcurls: work(['biceps'], ['forearms']),
  'trizeps-ueberkopf': work(['triceps']),
  // Rumpf
  crunches: work(['abs']),
  beinheben: work(['abs'], ['obliques']),
  bauchmaschine: work(['abs']),
  'crunches-kabel': work(['abs'], ['obliques']),
  'russischer-twist': work(['obliques'], ['abs']),
  unterarmstuetz: work(['abs'], ['obliques', 'lowerBack']),
  seitstuetz: work(['obliques'], ['abs', 'abductors']),
  // Beine und Po
  kniebeugen: work(['quads', 'glutes'], ['hamstrings', 'lowerBack', 'adductors']),
  ausfallschritte: work(['quads', 'glutes'], ['hamstrings', 'adductors']),
  'hip-thrust': work(['glutes'], ['hamstrings']),
  hackenschmidt: work(['quads'], ['glutes']),
  'bulgarische-kniebeugen': work(['quads', 'glutes'], ['hamstrings', 'adductors']),
  'rumaenisches-kreuzheben': work(['hamstrings', 'glutes'], ['lowerBack', 'forearms']),
}

/** Was die Übung mit dieser Kennung trainiert. null = eigene Übung, dazu weiß die App nichts. */
export const workOf = (id: string): Work | null => WORK[id] ?? null

const regionOf = new Map<Muscle, Region>(
  REGIONS.flatMap((region) => region.muscles.map((muscle) => [muscle, region.id] as const)),
)

const MUSCLE_NAMES: Record<Muscle, string> = {
  chest: 'Brust',
  frontDelt: 'vordere Schulter',
  sideDelt: 'seitliche Schulter',
  rearDelt: 'hintere Schulter',
  biceps: 'Bizeps',
  triceps: 'Trizeps',
  forearms: 'Unterarme',
  traps: 'Nacken',
  upperBack: 'oberer Rücken',
  lats: 'Latissimus',
  lowerBack: 'unterer Rücken',
  abs: 'Bauch',
  obliques: 'seitlicher Bauch',
  glutes: 'Gesäß',
  quads: 'Oberschenkel vorn',
  hamstrings: 'Oberschenkel hinten',
  adductors: 'Innenseite der Oberschenkel',
  abductors: 'Hüfte außen',
  calves: 'Waden',
}

/** "Trizeps und Brust": die Muskeln, um die es in einer Übung geht. Leer = eigene Übung */
export function mainMuscles(id: string): string {
  const all = (workOf(id)?.main ?? []).map((muscle) => MUSCLE_NAMES[muscle])
  // „vordere und seitliche Schulter": Das gemeinsame Wort steht nur beim letzten.
  const names = all.map((name, i) => {
    const [first, last] = name.split(' ')
    return last && all[i + 1]?.endsWith(` ${last}`) ? first : name
  })
  const text = names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}` : (names[0] ?? '')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Die Körperbereiche, um die es in einer Übung geht, ohne die Helfer */
export const mainRegions = (id: string): Region[] => [
  ...new Set((workOf(id)?.main ?? []).map((muscle) => regionOf.get(muscle) as Region)),
]

/** So viel zählt ein Muskel, der nur mithilft, gegenüber einem, um den es in der Übung geht. */
const HELP = 0.4
/** Ab so viel Arbeit leuchtet ein Muskel ganz: zwei Übungen für ihn oder eine und viel Mithilfe. */
const FULL = 2

/** Wie stark jeder Muskel dran war, 0 bis 1, aus den Kennungen aller erledigten Übungen */
export function levelsOf(exerciseIds: string[]): Record<Muscle, number> {
  const sum = Object.fromEntries([...regionOf.keys()].map((m) => [m, 0])) as Record<Muscle, number>
  for (const id of exerciseIds) {
    const entry = workOf(id)
    entry?.main.forEach((m) => (sum[m] += 1))
    entry?.also.forEach((m) => (sum[m] += HELP))
  }
  for (const m of regionOf.keys()) sum[m] = Math.min(1, sum[m] / FULL)
  return sum
}
