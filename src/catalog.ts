import type { Unit, WorkoutId } from './db'
import { seedExercises } from './seed'

/** Körperbereich, nach dem das Grundrepertoire geordnet ist */
export type Area = 'chest' | 'back' | 'shoulders' | 'arms' | 'core' | 'legs'

export const AREA_NAMES: Record<Area, string> = {
  chest: 'Brust',
  back: 'Rücken',
  shoulders: 'Schultern',
  arms: 'Arme',
  core: 'Rumpf',
  legs: 'Beine und Po',
}

/** Reihenfolge der Bereiche beim Hinzufügen: was zum Workout passt, steht oben. */
export const AREA_ORDER: Record<WorkoutId, Area[]> = {
  upper: ['chest', 'back', 'shoulders', 'arms', 'core', 'legs'],
  lower: ['legs', 'core', 'chest', 'back', 'shoulders', 'arms'],
}

/** Eine Übung aus dem Grundrepertoire, die sich in ein Workout aufnehmen lässt. */
export interface CatalogItem {
  id: string
  name: string
  area: Area
  /** kg = Gewicht, reps = Wiederholungen (Übungen mit dem eigenen Körpergewicht) */
  unit: Unit
  /** Schrittweite für Plus/Minus */
  step: number
  /** Drei Kernpunkte zur Ausführung */
  tips: string[]
}

/** Bereich der Übungen, mit denen die App startet (siehe src/seed.ts) */
const SEED_AREAS: Record<string, Area> = {
  hyperextensions: 'back',
  rueckenstrecker: 'back',
  'rudern-eng': 'back',
  'reverse-butterfly': 'shoulders',
  butterfly: 'chest',
  schraegbankdruecken: 'chest',
  bizepscurls: 'arms',
  trizepsdruecken: 'arms',
  brustpresse: 'chest',
  latzug: 'back',
  beinpresse: 'legs',
  beinstrecker: 'legs',
  beinbeuger: 'legs',
  adduktoren: 'legs',
  abduktoren: 'legs',
  wadenheben: 'legs',
}

// Die Startübungen gehören auch zum Repertoire. So lassen sie sich wieder aufnehmen,
// falls sie einmal entfernt wurden. Die Geräte-Einstellung ist persönlich und bleibt draußen.
const fromSeed: CatalogItem[] = seedExercises(0).map((e) => ({
  id: e.id,
  name: e.name,
  area: SEED_AREAS[e.id] ?? (e.workout === 'lower' ? 'legs' : 'chest'),
  unit: 'kg',
  step: e.step,
  tips: e.tips,
}))

// Übliche Übungen mit üblichen Hinweisen zur Ausführung.
const more: CatalogItem[] = [
  {
    // Auf der flachen Bank. Die schräge Bank ist eine eigene Übung und steht bei den Startübungen.
    id: 'bankdruecken',
    name: 'Bankdrücken',
    area: 'chest',
    unit: 'kg',
    step: 2.5,
    tips: [
      'Schulterblätter zusammen, fest auf die Bank',
      'Füße fest am Boden',
      'Kontrolliert zur Brustmitte senken',
    ],
  },
  {
    id: 'liegestuetze',
    name: 'Liegestütze',
    area: 'chest',
    unit: 'reps',
    step: 1,
    tips: [
      'Körper bildet eine gerade Linie, Bauch und Po fest',
      'Hände etwas breiter als die Schultern',
      'Brust bis knapp über den Boden senken',
    ],
  },
  {
    id: 'dips',
    name: 'Dips',
    area: 'chest',
    unit: 'reps',
    step: 1,
    tips: [
      'Schultern unten halten, nicht hochziehen',
      'Oberkörper leicht nach vorn neigen',
      'Nur so tief gehen, wie es die Schultern schmerzfrei zulassen',
    ],
  },
  {
    id: 'klimmzuege',
    name: 'Klimmzüge',
    area: 'back',
    unit: 'reps',
    step: 1,
    tips: [
      'Aus dem Hang starten, Schultern zuerst nach unten ziehen',
      'Brust zur Stange, Ellenbogen Richtung Hüfte',
      'Ohne Schwung, langsam ablassen',
    ],
  },
  {
    id: 'kurzhantelrudern',
    name: 'Kurzhantelrudern',
    area: 'back',
    unit: 'kg',
    step: 2.5,
    tips: [
      'Eine Hand und ein Knie auf die Bank, Rücken gerade',
      'Hantel zur Hüfte ziehen, Ellenbogen nah am Körper',
      'Oberkörper nicht mitdrehen',
    ],
  },
  {
    id: 'schulterdruecken',
    name: 'Schulterdrücken',
    area: 'shoulders',
    unit: 'kg',
    step: 2.5,
    tips: [
      'Bauch anspannen, kein Hohlkreuz',
      'Auf Ohrhöhe starten, senkrecht nach oben drücken',
      'Oben nicht ganz durchstrecken',
    ],
  },
  {
    id: 'seitheben',
    name: 'Seitheben',
    area: 'shoulders',
    unit: 'kg',
    step: 1,
    tips: [
      'Ellenbogen leicht gebeugt lassen',
      'Nur bis auf Schulterhöhe heben',
      'Ohne Schwung, langsam ablassen',
    ],
  },
  {
    id: 'face-pulls',
    name: 'Face Pulls',
    area: 'shoulders',
    unit: 'kg',
    step: 2.5,
    tips: [
      'Seil auf Gesichtshöhe einstellen',
      'Zum Gesicht ziehen, Ellenbogen hoch und nach außen',
      'Am Ende die Schulterblätter zusammenziehen',
    ],
  },
  {
    id: 'hammercurls',
    name: 'Hammercurls',
    area: 'arms',
    unit: 'kg',
    step: 1,
    tips: [
      'Handflächen zeigen zueinander',
      'Ellenbogen bleiben am Körper',
      'Ohne Schwung, langsam ablassen',
    ],
  },
  {
    id: 'crunches',
    name: 'Crunches',
    area: 'core',
    unit: 'reps',
    step: 1,
    tips: [
      'Unterer Rücken bleibt am Boden',
      'Nicht am Kopf ziehen, Blick schräg nach oben',
      'Beim Hochkommen ausatmen',
    ],
  },
  {
    id: 'beinheben',
    name: 'Beinheben im Liegen',
    area: 'core',
    unit: 'reps',
    step: 1,
    tips: [
      'Unterer Rücken bleibt am Boden',
      'Beine langsam senken, nicht ablegen',
      'Ohne Schwung arbeiten',
    ],
  },
  {
    id: 'bauchmaschine',
    name: 'Bauchmaschine',
    area: 'core',
    unit: 'kg',
    step: 2.5,
    tips: [
      'Aus dem Bauch einrollen, nicht mit den Armen ziehen',
      'Beim Einrollen ausatmen',
      'Langsam zurück, Gewicht nicht absetzen',
    ],
  },
  {
    id: 'kniebeugen',
    name: 'Kniebeugen',
    area: 'legs',
    unit: 'kg',
    step: 2.5,
    tips: [
      'Füße etwa schulterbreit, Fußspitzen leicht nach außen',
      'Rücken gerade, Brust aufrecht',
      'Knie zeigen in Richtung der Fußspitzen',
    ],
  },
  {
    id: 'kreuzheben',
    name: 'Kreuzheben',
    area: 'legs',
    unit: 'kg',
    step: 2.5,
    tips: [
      'Stange nah am Körper führen',
      'Rücken gerade, Bauch fest anspannen',
      'Aus den Beinen heben, oben nicht überstrecken',
    ],
  },
  {
    id: 'ausfallschritte',
    name: 'Ausfallschritte',
    area: 'legs',
    unit: 'kg',
    step: 2.5,
    tips: [
      'Großer Schritt, Oberkörper bleibt aufrecht',
      'Vorderes Knie bleibt über dem Fuß',
      'Hinteres Knie bis knapp über den Boden senken',
    ],
  },
  {
    id: 'hip-thrust',
    name: 'Hip Thrust',
    area: 'legs',
    unit: 'kg',
    step: 2.5,
    tips: [
      'Schulterblätter auf die Bankkante legen',
      'Füße so stellen, dass die Unterschenkel oben senkrecht stehen',
      'Oben den Po anspannen, kein Hohlkreuz',
    ],
  },
]

/** Das ganze Grundrepertoire, innerhalb eines Bereichs nach Name geordnet. */
export const CATALOG: CatalogItem[] = [...fromSeed, ...more].sort((a, b) =>
  a.name.localeCompare(b.name, 'de'),
)
