// Die Dehnrunde für zu Hause: sechs Übungen auf einer Matte, ohne Geräte.
// Die Übungen stehen fest hier. In der App ändern lässt sich die Liste noch nicht.

export interface Stretch {
  /** Kennung, zugleich die Kennung der Figur in src/body/motions.ts (ohne „dehnen-") und in src/stretchFigures.ts */
  id: string
  name: string
  /** Wo man die Dehnung spürt. An der Figur leuchtet diese Stelle. */
  feel: string
  /** Dauer in Sekunden. Bei Übungen je Seite gilt sie für jede Seite. */
  seconds: number
  /** Nur bei Übungen je Seite: was links und was rechts heißt, erst links, dann rechts. */
  sides?: [string, string]
  /** Sekunden zum Einrichten vor der Übung, mit der Vorführung. Fehlt die Angabe, gilt PREP_SECONDS. */
  prep?: number
  /** Zwei kurze Hinweise. Zu sehen nur, wenn das Gerät die 3D-Figur nicht zeigen kann. */
  tips: [string, string]
}

/**
 * Zeit zum Einrichten vor jeder Übung, in Sekunden. In den ersten rund 11 Sekunden führt die Figur
 * die ganze Übung vor, danach bleiben gut 4 Sekunden, um in Stellung zu gehen.
 */
export const PREP_SECONDS = 15
/** Vor der zweiten Seite ist die Übung schon bekannt, da reicht der Wechsel. */
export const SECOND_PREP_SECONDS = 5

/**
 * Ab so vielen gedehnten Sekunden zählt eine Runde. Wer nur durchblättert und fast alles
 * überspringt, bekommt keinen Eintrag „Heute gedehnt".
 */
export const MIN_ROUND_SECONDS = 60

// Die Reihenfolge spart Umlagern: erst im Vierfüßlerstand, dann am Boden, zum Schluss im Stehen.
// Vor dem Weg zum Türrahmen bleibt mehr Zeit zum Einrichten.
export const STRETCHES: Stretch[] = [
  {
    id: 'dehnen-katze-kuh',
    name: 'Katze-Kuh',
    feel: 'Rücken und Bauch',
    seconds: 45,
    tips: [
      'Hände unter den Schultern, Knie unter der Hüfte',
      'Langsam wechseln: Rücken rund machen, dann durchhängen lassen',
    ],
  },
  {
    id: 'dehnen-kindhaltung',
    name: 'Kindhaltung',
    feel: 'Rücken',
    seconds: 45,
    tips: ['Gesäß zu den Fersen, Arme lang nach vorn', 'Stirn Richtung Boden, ruhig in den Rücken atmen'],
  },
  {
    id: 'dehnen-hueftbeuger',
    name: 'Hüftbeuger im Ausfallschritt',
    feel: 'Hüfte vorn',
    seconds: 40,
    sides: ['Linkes Knie am Boden', 'Rechtes Knie am Boden'],
    tips: ['Vorderes Knie über dem Fuß', 'Becken nach vorn schieben, Oberkörper aufrecht'],
  },
  {
    id: 'dehnen-vorbeuge',
    name: 'Vorbeuge im Sitzen',
    feel: 'Rückseite der Beine',
    seconds: 60,
    tips: ['Knie leicht gebeugt lassen', 'Mit langem Rücken nach vorn neigen, nicht ziehen'],
  },
  {
    id: 'dehnen-gesaess',
    name: 'Gesäß im Liegen',
    feel: 'Gesäß',
    seconds: 40,
    sides: ['Linker Knöchel auf dem rechten Knie', 'Rechter Knöchel auf dem linken Knie'],
    tips: ['Auf dem Rücken, Kopf bleibt am Boden', 'Beide Beine mit den Händen zur Brust ziehen'],
  },
  {
    id: 'dehnen-brust',
    name: 'Brust am Türrahmen',
    feel: 'Brust und Schulter',
    seconds: 30,
    prep: 20,
    sides: ['Linker Arm am Rahmen', 'Rechter Arm am Rahmen'],
    tips: [
      'Unterarm an den Rahmen, Ellbogen auf Schulterhöhe',
      'Einen kleinen Schritt vor und leicht wegdrehen',
    ],
  },
]

/** Ein Abschnitt der Runde: eine Übung oder eine Seite davon, mit der Zeit zum Einrichten davor. */
export interface Step {
  stretch: Stretch
  /** Nummer der Übung in der Runde, ab 1 */
  number: number
  /** Was auf dieser Seite gilt, zum Beispiel „Linkes Knie am Boden". null = Übung ohne Seiten */
  side: string | null
  /** true = die zweite Seite. Die Figur steht dann seitenverkehrt. */
  second: boolean
  /** Sekunden zum Einrichten davor */
  prep: number
  /** true = Beim Einrichten führt die Figur zuerst die ganze Übung vor. */
  preview: boolean
  /** Sekunden, die gehalten wird */
  seconds: number
}

/** Die Runde als Folge von Abschnitten: Übungen je Seite zählen zweimal. */
export const STEPS: Step[] = STRETCHES.flatMap((stretch, i): Step[] => {
  const first = stretch.prep ?? PREP_SECONDS
  const base = { stretch, number: i + 1, seconds: stretch.seconds, second: false, preview: true }
  if (!stretch.sides) return [{ ...base, side: null, prep: first }]
  return [
    { ...base, side: stretch.sides[0], prep: first },
    { ...base, side: stretch.sides[1], prep: SECOND_PREP_SECONDS, second: true, preview: false },
  ]
})

/** Reine Dehnzeit der ganzen Runde in Sekunden */
export const HOLD_SECONDS = STEPS.reduce((sum, step) => sum + step.seconds, 0)

/** Dauer der ganzen Runde mit Einrichten, auf volle Minuten gerundet */
export const ROUND_MINUTES = Math.round(
  STEPS.reduce((sum, step) => sum + step.prep + step.seconds, 0) / 60,
)
