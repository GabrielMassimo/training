// Kurze Töne fürs Dehnen und Atmen. Sie werden im Gerät erzeugt (Web Audio): Es gibt keine
// Tondatei, deshalb funktionieren sie auch ohne Netz.
//
// Auf dem iPhone richten sich diese Töne nach dem Stummschalter: Steht das iPhone auf lautlos,
// bleibt auch die App still. Laufende Musik wird nicht unterbrochen. Beides ließe sich nur
// zusammen ändern (`navigator.audioSession.type = 'playback'`), deshalb bleibt es so.

/**
 * Dehnen: start = jetzt dehnen, end = Abschnitt vorbei, done = Runde geschafft.
 * Atmen: in = einatmen, hold = halten, out = ausatmen, rest = Übung zu Ende.
 */
export type Tone = 'start' | 'end' | 'done' | 'in' | 'hold' | 'out' | 'rest'

interface Sound {
  /** Tonhöhen in Hertz, nacheinander gespielt */
  notes: number[]
  /** Länge eines Tons in Sekunden */
  length: number
  /** So lange schwillt ein Ton an, in Sekunden */
  rise: number
  /** Lautstärke, 1 wäre voll */
  volume: number
}

const stretch = (notes: number[]): Sound => ({ notes, length: 0.32, rise: 0.02, volume: 0.25 })
// Beim Atmen klingen die Töne tiefer, leiser und länger, denn sie sollen auch abends nicht stören.
const breath = (notes: number[], volume = 0.07): Sound => ({ notes, length: 0.9, rise: 0.06, volume })

const SOUNDS: Record<Tone, Sound> = {
  start: stretch([784]),
  end: stretch([659, 523]),
  done: stretch([523, 659, 784]),
  in: breath([392]),
  hold: breath([330], 0.03),
  out: breath([262]),
  rest: breath([262, 330]),
}

/** Abstand zwischen zwei Tönen einer Folge, in Sekunden */
const GAP = 0.2

let context: AudioContext | null = null

/**
 * Macht den Ton bereit. Das muss direkt in einem Tipp passieren (Starten, Weiter dehnen, Weiter atmen),
 * sonst lässt das iPhone keinen Ton zu.
 */
export function unlockTone(): void {
  try {
    const Maker =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Maker) return
    // 'playback': lieber ein paar Millisekunden später als mit Aussetzern, wenn das Gerät viel zeichnet.
    context ??= new Maker({ latencyHint: 'playback' })
    // Nach einer Unterbrechung (Anruf, App im Hintergrund) steht der Ton still.
    if (context.state !== 'running') void context.resume().catch(() => {})
  } catch {
    // Ohne Ton läuft der Timer genauso.
    context = null
  }
}

/** Der bereite Ton, für das Meeresrauschen (src/useSea.ts). null = noch nicht oder nicht mehr bereit */
export const soundContext = (): AudioContext | null =>
  context?.state === 'running' ? context : null

/** Spielt einen der Töne. Ist der Ton nicht bereit, passiert nichts. */
export function playTone(tone: Tone): void {
  const audio = context
  if (!audio || audio.state !== 'running') return
  try {
    const { notes, length, rise, volume: loud } = SOUNDS[tone]
    notes.forEach((frequency, i) => {
      const from = audio.currentTime + i * GAP
      const source = audio.createOscillator()
      const volume = audio.createGain()
      source.type = 'sine'
      source.frequency.value = frequency
      // Weich an- und abschwellen, damit es nicht knackt.
      volume.gain.setValueAtTime(0.0001, from)
      volume.gain.exponentialRampToValueAtTime(loud, from + rise)
      volume.gain.exponentialRampToValueAtTime(0.0001, from + length - 0.02)
      source.connect(volume)
      volume.connect(audio.destination)
      source.start(from)
      source.stop(from + length)
    })
  } catch {
    // Ein Ton, der nicht klappt, darf den Timer nicht aufhalten.
  }
}

/** Gibt den Ton wieder frei, sobald der Bildschirm zum Dehnen oder Atmen geschlossen ist. */
export function releaseTone(): void {
  const audio = context
  context = null
  // Kurz warten, damit der letzte Ton ausklingen kann.
  if (audio) window.setTimeout(() => void audio.close().catch(() => {}), 1500)
}
