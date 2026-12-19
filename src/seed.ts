import type { Exercise, WorkoutId } from './db'

type Seed = Pick<Exercise, 'id' | 'name' | 'weight' | 'step' | 'tips' | 'setting'>

// Startwerte aus den Sport-Notizen (Stand Dezember 2026).
// Die Tipps bei "Rudern eng" und "Reverse Butterfly" stammen aus den Notizen, der Rest sind übliche Hinweise.
const upper: Seed[] = [
  {
    // Am schrägen Polster, das Gewicht vor der Brust
    id: 'hyperextensions',
    name: 'Hyperextensions',
    weight: 18,
    step: 2.5,
    setting: 'Einstellung 6',
    tips: [
      'Polster knapp unter der Hüfte, Gewicht an die Brust',
      'Mit geradem Rücken absenken',
      'Nur bis zur geraden Linie aufrichten, nicht überstrecken',
    ],
  },
  {
    id: 'rudern-eng',
    name: 'Rudern eng',
    weight: 47.5,
    step: 2.5,
    tips: [
      'Beine fast ausgestreckt',
      'Rücken leicht einkrümmen',
      'Griff zum Bauch ziehen, Ellenbogen eng',
    ],
  },
  {
    id: 'reverse-butterfly',
    name: 'Reverse Butterfly',
    weight: 22.5,
    step: 2.5,
    tips: [
      'Ellenbogen nach außen drehen',
      'Arme nicht überstrecken',
      'Schultern unten lassen',
    ],
  },
  {
    id: 'butterfly',
    name: 'Butterfly',
    weight: 30,
    step: 2.5,
    tips: [
      'Ellenbogen leicht gebeugt lassen',
      'Schultern hinten und unten halten',
      'Langsam zurückführen',
    ],
  },
  {
    id: 'schraegbankdruecken',
    name: 'Schrägbankdrücken',
    weight: 24,
    step: 1,
    tips: [
      'Schulterblätter zusammen, fest auf die Bank',
      'Füße fest am Boden',
      'Kontrolliert zur oberen Brust senken',
    ],
  },
  {
    id: 'bizepscurls',
    name: 'Bizepscurls',
    weight: 15,
    step: 2.5,
    tips: [
      'Ellenbogen bleiben am Körper',
      'Kein Schwung aus dem Rücken',
      'Langsam ablassen',
    ],
  },
  {
    id: 'trizepsdruecken',
    name: 'Trizepsdrücken am Kabel',
    weight: 15,
    step: 2.5,
    tips: [
      'Ellenbogen eng am Körper fixieren',
      'Nur die Unterarme bewegen',
      'Unten ganz strecken, langsam zurück',
    ],
  },
  {
    id: 'brustpresse',
    name: 'Brustpresse',
    weight: 27,
    step: 2.5,
    tips: [
      'Griffe auf Brusthöhe einstellen',
      'Schulterblätter bleiben an der Lehne',
      'Arme nicht ganz durchstrecken',
    ],
  },
  {
    id: 'latzug',
    name: 'Latzug',
    weight: 26.5,
    step: 2.5,
    tips: [
      'Brust raus, leicht zurücklehnen',
      'Stange zur oberen Brust ziehen',
      'Schultern tief, Ellenbogen nach unten',
    ],
  },
  {
    // Am Gerät im Sitzen. Noch ohne Wert, steht deshalb am Ende.
    id: 'rueckenstrecker',
    name: 'Rückenstrecker',
    weight: null,
    step: 2.5,
    tips: [
      'Polster auf Höhe der Schulterblätter',
      'Mit geradem Rücken nach hinten drücken',
      'Langsam zurück, Gewicht nicht absetzen',
    ],
  },
]

const lower: Seed[] = [
  {
    id: 'beinpresse',
    name: 'Beinpresse',
    weight: 89.5,
    step: 2.5,
    tips: [
      'Füße schulterbreit auf die Platte',
      'Knie nicht ganz durchstrecken',
      'Unterer Rücken bleibt am Polster',
    ],
  },
  {
    id: 'beinstrecker',
    name: 'Beinstrecker',
    weight: null,
    step: 2.5,
    tips: [
      'Knie auf Höhe der Drehachse',
      'Oben kurz halten',
      'Langsam ablassen',
    ],
  },
  {
    id: 'beinbeuger',
    name: 'Beinbeuger',
    weight: null,
    step: 2.5,
    tips: [
      'Polster knapp über der Ferse',
      'Hüfte bleibt am Polster',
      'Langsam zurückführen',
    ],
  },
  {
    id: 'adduktoren',
    name: 'Adduktoren',
    weight: null,
    step: 2.5,
    tips: [
      'Rücken an der Lehne',
      'Kontrolliert schließen',
      'Langsam öffnen, nicht zurückschnellen lassen',
    ],
  },
  {
    id: 'abduktoren',
    name: 'Abduktoren',
    weight: null,
    step: 2.5,
    tips: [
      'Rücken an der Lehne',
      'Aus der Hüfte nach außen drücken',
      'Außen kurz halten',
    ],
  },
  {
    id: 'wadenheben',
    name: 'Wadenheben',
    weight: null,
    step: 2.5,
    tips: [
      'Fußballen auf der Kante',
      'Ganz hochdrücken, kurz halten',
      'Ferse langsam tief absenken',
    ],
  },
]

/**
 * Gewichte von vor der App, aus den Sport-Notizen, das älteste zuerst.
 * Sie haben kein Datum und dienen nur als Startpunkte der Gewichtskurven.
 * Der letzte Wert ist jeweils der Stand beim Start der App.
 */
export const EARLIER_WEIGHTS: Record<string, number[]> = {
  hyperextensions: [18],
  'rudern-eng': [37.5, 47.5],
  'reverse-butterfly': [22.5],
  butterfly: [27, 30],
  schraegbankdruecken: [17, 19, 22, 24],
  bizepscurls: [15],
  trizepsdruecken: [12.5, 15],
  brustpresse: [27],
  latzug: [21.5, 26.5],
  beinpresse: [89.5],
}

export function seedExercises(now: number): Exercise[] {
  const build = (workout: WorkoutId, list: Seed[]): Exercise[] =>
    list.map((e, position) => ({
      ...e,
      ...(EARLIER_WEIGHTS[e.id] ? { earlier: EARLIER_WEIGHTS[e.id] } : {}),
      workout,
      position,
      updatedAt: now,
    }))
  return [...build('upper', upper), ...build('lower', lower)]
}
