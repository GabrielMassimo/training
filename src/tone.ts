// Kurze Töne fürs Dehnen und für die Pausenuhr im Workout, dazu der Zugang zum Ton für alle Übungen. Die Töne
// werden im Gerät erzeugt (Web Audio): Es gibt keine Tondatei, deshalb funktionieren sie auch ohne Netz.
//
// Beim Dehnen und bei der Pausenuhr richtet sich der Ton nach dem Stummschalter des iPhones und unterbricht keine Musik.
// Beim Atmen ist es umgekehrt (`soundOverMute`): Wer die Augen zu hat, braucht den Klang auch dann,
// wenn das iPhone auf lautlos steht. Beides zusammen lässt das iPhone nicht zu.

/** start = jetzt dehnen, end = Abschnitt vorbei, done = Runde geschafft, rest = Pause zwischen zwei Sätzen vorbei */
export type Tone = 'start' | 'end' | 'done' | 'rest'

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

const SOUNDS: Record<Tone, Sound> = {
  start: stretch([784]),
  end: stretch([659, 523]),
  done: stretch([523, 659, 784]),
  // Tiefer und länger als beim Dehnen, damit er sich gegen Musik durchsetzt, ohne zu piepen.
  rest: { notes: [392, 523], length: 0.6, rise: 0.02, volume: 0.32 },
}

/** Abstand zwischen zwei Tönen einer Folge, in Sekunden */
const GAP = 0.2

let context: AudioContext | null = null

/**
 * true = Der Ton kommt auch, wenn das iPhone auf lautlos steht, dafür hält andere Musik an.
 * Am besten vor `unlockTone` aufrufen. Ältere Geräte kennen die Einstellung nicht.
 */
export function soundOverMute(on: boolean): void {
  try {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession
    if (session) session.type = on ? 'playback' : 'auto'
  } catch {
    // Dann gilt der Stummschalter.
  }
}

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

/** Der bereite Ton, für den Klang beim Atmen (src/useBreathSound.ts). null = noch nicht oder nicht mehr bereit */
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
  window.setTimeout(() => {
    void audio?.close().catch(() => {})
    if (!context) soundOverMute(false)
  }, 1500)
}
