/*
 * Meeresrauschen, das dem Atem folgt: Beim Einatmen rollt die Welle heran, beim Ausatmen bricht sie
 * und läuft weich zischend zurück. Es wird wie die Töne im Gerät erzeugt (Web Audio), aus Rauschen und
 * Filtern. Eine Tondatei gibt es nicht, deshalb geht es auch ohne Netz.
 *
 * Drei Schichten: `deep` ist das ferne, gleichmäßige Grollen, `wash` die Welle selbst und `fizz`
 * der Schaum, der über den Sand läuft.
 */

export type SeaPhase = 'calm' | 'in' | 'full' | 'out' | 'empty'

export interface Sea {
  /** Der neue Abschnitt des Atems und wie viele Sekunden er noch dauert */
  breathe: (phase: SeaPhase, seconds: number) => void
  /** Blendet das Rauschen ein (1) oder aus (0) */
  fade: (to: 0 | 1, seconds: number) => void
  /** Blendet aus und beendet das Rauschen */
  stop: (seconds: number) => void
}

/** Gesamte Lautstärke, 1 wäre voll. Leise genug, dass die Töne zum Atmen darüber zu hören sind. */
const VOLUME = 0.45
/** Länge der Schleifen in Sekunden. Sie sind verschieden lang, damit sich nichts hörbar wiederholt. */
const LOOPS = { deep: 11, wash: 8.3, fizz: 6.7 }
/** So lange gehen Ende und Anfang einer Schleife ineinander über, damit man die Naht nicht hört. */
const BLEND = 0.8

/** So dumpf klingt die Welle, wenn das Wasser ruht (Hertz) */
const CALM_CUT = 560

/** Schreibt Rauschen in die Liste. Als eine Schleife am Stück, denn es sind rund zwei Millionen Werte. */
type Noise = (out: Float32Array) => void

/** Füllt eine Schleife mit Rauschen, links und rechts verschieden. Das klingt weit. */
function noiseLoop(audio: BaseAudioContext, seconds: number, noise: Noise): AudioBuffer {
  const rate = audio.sampleRate
  const length = Math.floor(seconds * rate)
  const blend = Math.floor(BLEND * rate)
  const buffer = audio.createBuffer(2, length, rate)
  // Vorweg ein Stück, in dem sich das Rauschen einpendelt, hinten eines für den Übergang
  const settle = 4000
  const raw = new Float32Array(settle + length + blend)
  for (let side = 0; side < 2; side++) {
    noise(raw)
    const data = buffer.getChannelData(side)
    data.set(raw.subarray(settle, settle + length))
    // Was nach dem Ende käme, wird in den Anfang geblendet.
    for (let i = 0; i < blend; i++) {
      const share = (i / blend) * (Math.PI / 2)
      data[i] = data[i] * Math.sin(share) + raw[settle + length + i] * Math.cos(share)
    }
  }
  return buffer
}

/** Dumpfes Rauschen, wie fernes Grollen */
const brown: Noise = (out) => {
  let last = 0
  for (let i = 0; i < out.length; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02
    out[i] = last * 3.5
  }
}

/** Rauschen, in dem Tiefen und Höhen gleich stark klingen, wie eine Welle */
const pink: Noise = (out) => {
  let a = 0
  let b = 0
  let c = 0
  for (let i = 0; i < out.length; i++) {
    const w = Math.random() * 2 - 1
    a = 0.99765 * a + w * 0.099046
    b = 0.963 * b + w * 0.2965164
    c = 0.57 * c + w * 1.0526913
    out[i] = (a + b + c + w * 0.1848) * 0.16
  }
}

/**
 * Weiches Zischen: Rauschen ohne die schärfsten Höhen, das ganz langsam auf- und abschwillt. Keine
 * einzelnen Bläschen einbauen: Kurze Spitzen hört man als Knistern (gemeldet am 22.12.2026).
 */
const hiss: Noise = (out) => {
  let soft = 0
  let level = 0.8
  let target = 0.8
  let wait = 0
  for (let i = 0; i < out.length; i++) {
    if (wait-- <= 0) {
      target = 0.65 + Math.random() * 0.35
      wait = Math.floor(6000 + Math.random() * 12000)
    }
    level += (target - level) * 0.0002
    soft += 0.5 * (Math.random() * 2 - 1 - soft)
    out[i] = soft * level
  }
}

export function createSea(audio: BaseAudioContext): Sea {
  const master = audio.createGain()
  master.gain.value = 0
  master.connect(audio.destination)

  const layer = (seconds: number, noise: Noise, type: BiquadFilterType, cut: number) => {
    const source = audio.createBufferSource()
    source.buffer = noiseLoop(audio, seconds, noise)
    source.loop = true
    const filter = audio.createBiquadFilter()
    filter.type = type
    filter.frequency.value = cut
    filter.Q.value = 0.4
    const gain = audio.createGain()
    gain.gain.value = 0
    source.connect(filter)
    filter.connect(gain)
    gain.connect(master)
    source.start()
    return { source, cut: filter.frequency, gain: gain.gain }
  }

  const deep = layer(LOOPS.deep, brown, 'lowpass', 400)
  const wash = layer(LOOPS.wash, pink, 'lowpass', CALM_CUT)
  const fizz = layer(LOOPS.fizz, hiss, 'highpass', 2400)
  deep.gain.value = 0.22
  wash.gain.value = 0.05

  /** Wohin jeder Regler gerade unterwegs ist: [Zeitpunkt, Wert], der erste Punkt ist der Beginn */
  const paths = new Map<AudioParam, [number, number][]>()

  /** Wo ein Regler jetzt steht. Selbst gerechnet, denn nicht jedes Gerät meldet es unterwegs genau. */
  const standing = (param: AudioParam, now: number) => {
    const path = paths.get(param)
    if (!path) return param.value
    const next = path.findIndex(([at]) => at > now)
    if (next < 0) return path[path.length - 1][1]
    if (next === 0) return path[0][1]
    const [fromAt, from] = path[next - 1]
    const [toAt, to] = path[next]
    return from + ((to - from) * (now - fromAt)) / (toAt - fromAt)
  }

  /** Führt einen Regler vom jetzigen Stand aus durch die Punkte [Sekunden ab jetzt, Wert]. */
  const glide = (param: AudioParam, points: [number, number][]) => {
    const now = audio.currentTime
    const from = standing(param, now)
    paths.set(param, [[now, from], ...points.map(([after, value]): [number, number] => [now + after, value])])
    param.cancelScheduledValues(now)
    param.setValueAtTime(from, now)
    for (const [after, value] of points) param.linearRampToValueAtTime(value, now + after)
  }

  return {
    breathe(phase, seconds) {
      const t = Math.max(0.3, seconds)
      // Keine Welle ist wie die andere.
      const size = 0.85 + Math.random() * 0.3
      if (phase === 'in') {
        glide(wash.gain, [[t * 0.55, 0.2 * size], [t, 0.62 * size]])
        glide(wash.cut, [[t * 0.55, 700], [t, 1900 * size]])
        glide(fizz.gain, [[t * 0.6, 0.015], [t, 0.09 * size]])
        glide(deep.gain, [[t, 0.34]])
      } else if (phase === 'full') {
        const fall = Math.min(t, 3)
        glide(wash.gain, [[fall, 0.26 * size]])
        glide(wash.cut, [[fall, 1000]])
        glide(fizz.gain, [[fall, 0.05]])
      } else if (phase === 'out') {
        glide(wash.gain, [[t * 0.14, 0.5 * size], [t * 0.5, 0.24 * size], [t, 0.05]])
        glide(wash.cut, [[t * 0.12, 2300 * size], [t, CALM_CUT]])
        glide(fizz.gain, [[t * 0.2, 0.17 * size], [t * 0.6, 0.08], [t, 0.008]])
        glide(deep.gain, [[t, 0.2]])
      } else {
        const fall = Math.min(t, 1.5)
        glide(wash.gain, [[fall, 0.05]])
        glide(wash.cut, [[fall, CALM_CUT]])
        glide(fizz.gain, [[fall, 0.005]])
      }
    },
    fade(to, seconds) {
      glide(master.gain, [[seconds, to * VOLUME]])
    },
    stop(seconds) {
      glide(master.gain, [[seconds, 0]])
      for (const { source } of [deep, wash, fizz]) source.stop(audio.currentTime + seconds + 0.1)
    },
  }
}
