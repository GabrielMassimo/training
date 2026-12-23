/*
 * Der Klang der Atemübungen, gebaut zum Folgen mit geschlossenen Augen. Jeder Abschnitt hat seine
 * eigene Klangart, dazu ändern sich Lautstärke und Tonhöhe:
 *
 *   Einatmen   wird geblasen: Ein Akkord wie von der Shō (japanische Mundorgel) schwillt an, Ton für Ton
 *              kommt dazu. Eine Welle rollt heran.
 *   Halten     steht: ein weicher Ton zu Beginn, danach bewegt sich nichts. Mit voller Lunge bleibt der
 *              Akkord warm und leise liegen, mit leerer ist es still bis auf das ruhige Meer. Hier darf
 *              nichts im Sekundentakt ticken: Hohe Tropfen klangen wie ein Warnsignal.
 *   Ausatmen   wird angeschlagen: eine Klangschale, die Welle bricht und läuft aus. Der Akkord
 *              verschwindet von oben nach unten.
 *
 * Bevor sich der Atem wieder bewegt, kommen zwei weiche Töne, vor dem Ausatmen fallend, vor dem
 * Einatmen steigend.
 *
 * Das Meer sind echte Aufnahmen (src/sounds/, Herkunft in QUELLEN.md dort). Alles andere entsteht im
 * Gerät (Web Audio). Jeder Abschnitt wird im Ganzen auf der Uhr des Tons geplant, nicht Bild für Bild.
 */
import swell1 from './sounds/anlauf-1.m4a'
import swell2 from './sounds/anlauf-2.m4a'
import calm from './sounds/ruhe.m4a'
import wave1 from './sounds/welle-1.m4a'
import wave2 from './sounds/welle-2.m4a'
import wave3 from './sounds/welle-3.m4a'

/** before = die Zeit vor dem ersten Atemzug, full = eingeatmet halten, empty = ausgeatmet halten */
export type Part = 'before' | 'in' | 'full' | 'out' | 'empty'

export interface Step {
  part: Part
  /** Länge des Abschnitts in Sekunden */
  length: number
  /** So viele Sekunden davon sind schon vorbei, zum Beispiel nach einer Pause */
  into: number
  /** Atemzug, ab 0 gezählt */
  round: number
  /** Was danach kommt. null = Die Übung ist zu Ende. */
  next: Part | null
}

export interface BreathSound {
  /** Spielt einen Abschnitt, von der Stelle an, an der er gerade steht */
  play: (step: Step) => void
  /** Zwei Schläge der Schale, das Meer klingt aus */
  end: () => void
  /** Schaltet Meer und Töne einzeln ein und aus */
  set: (sea: boolean, tones: boolean) => void
  /** Blendet alles aus. `play` holt es wieder zurück. */
  hush: (seconds: number) => void
  /** Blendet alles aus und beendet es */
  stop: (seconds: number) => void
}

export interface SeaSamples {
  /** Anrollende Wellen fürs Einatmen */
  swells: AudioBuffer[]
  /** Brechende Wellen fürs Ausatmen */
  waves: AudioBuffer[]
  /** Leises Wasser ohne Welle */
  calm: AudioBuffer
}

/** Lautstärke von Meer und Tönen. 1 wäre so laut wie die Aufnahme. */
const SEA = 0.8
const TONES = 1
/** So lange klingt das Meer nach der Übung aus, in Sekunden */
const END_SECONDS = 8

/** Bei dieser Sekunde sind die anrollenden Wellen am lautesten, in der Reihenfolge der Dateien */
const SWELL_TOPS = [5.2, 5.4]
/** Am Rand jeder Aufnahme bleibt so viel ungenutzt: Je nach Gerät ist sie um ein paar Hundertstel verschoben. */
const EDGE = 0.1

/*
 * Tonvorrat: reine Quinten auf A (A H D E Fis), damit Akkord, Schale und die weichen Töne zusammenpassen.
 * Einen Klang allein zu verschieben zerstört die Stimmung.
 */
/** Der Akkord von unten nach oben: Tonhöhe in Hertz und Stärke */
const CHORD: [number, number][] = [
  [220, 0.9],
  [330, 0.7],
  [440, 0.55],
  [660, 0.42],
  [742.5, 0.32],
  [990, 0.26],
]
/**
 * Diese Töne des Akkords bleiben beim Halten liegen: nur die zwei tiefsten, die hohen klängen dünn und wach.
 * Der dritte (440) fehlt, weil das Halten mit ihm beginnt: Zusammen löschen sie sich je nach Zufall aus.
 */
const REST = [0, 1]
/** Ein kürzeres Halten mit leerer Lunge beginnt ohne eigenen Ton. */
export const SHORT_HOLD = 3
const REED = [1, 0.5, 0.28, 0.16, 0.1, 0.06, 0.03, 0.02]
/**
 * Die weichen Töne. Alle liegen unter 450 Hz: Darüber klingt ein einzelner Ton schnell wie ein Piepen.
 * Mit voller Lunge beginnt das Halten eine Oktave höher als mit leerer.
 */
const SOFT_FULL = 440
const SOFT_EMPTY = 220
/** Die zwei Töne vor dem Wechsel, eine Quarte auseinander */
const SOFT_HIGH = 440
const SOFT_LOW = 330
/** Derselbe Ton wie im Akkord. Knapp daneben (früher 247,5) reibt er sich mit dem tiefsten Ton. */
const BOWL_OUT = 330
/** Die Schale zu Beginn und am Ende der Übung klingt höher als die beim Ausatmen. */
const BOWL_FRAME = 440

let loading: Promise<SeaSamples> | null = null

/** Lädt die Aufnahmen, höchstens einmal. Klappt es nicht, versucht es der nächste Aufruf neu. */
export function loadSea(): Promise<SeaSamples> {
  const fetchAll = async (): Promise<SeaSamples> => {
    // Zum Entpacken braucht es keinen Tipp, deshalb geht das schon auf der Auswahlseite.
    const audio = new OfflineAudioContext(2, 1, 48000)
    const load = async (url: string) => {
      const answer = await fetch(url)
      if (!answer.ok) throw new Error(`Meeresrauschen: ${answer.status}`)
      return audio.decodeAudioData(await answer.arrayBuffer())
    }
    const [a, b, c, d, e, f] = await Promise.all([swell1, swell2, wave1, wave2, wave3, calm].map(load))
    return { swells: [a, b], waves: [c, d, e], calm: loopOf(audio, f) }
  }
  loading ??= fetchAll().catch((error) => {
    loading = null
    throw error
  })
  return loading
}

/** Macht aus einer Aufnahme eine Schleife: Was nach dem Ende käme, wird in den Anfang geblendet. */
function loopOf(audio: BaseAudioContext, from: AudioBuffer): AudioBuffer {
  const rate = from.sampleRate
  const edge = Math.floor(EDGE * rate)
  const blend = Math.floor(1.5 * rate)
  const length = from.length - 2 * edge - blend
  const loop = audio.createBuffer(from.numberOfChannels, length, rate)
  for (let side = 0; side < from.numberOfChannels; side++) {
    const raw = from.getChannelData(side).subarray(edge)
    const data = loop.getChannelData(side)
    data.set(raw.subarray(0, length))
    for (let i = 0; i < blend; i++) {
      const share = (i / blend) * (Math.PI / 2)
      data[i] = data[i] * Math.sin(share) + raw[length + i] * Math.cos(share)
    }
  }
  return loop
}

/** Ein Verlauf: Sekunden seit Beginn des Abschnitts und Wert, der Reihe nach */
type Curve = [number, number][]

function valueOf(curve: Curve, at: number): number {
  const next = curve.findIndex(([time]) => time > at)
  if (next < 0) return curve[curve.length - 1][1]
  if (next === 0) return curve[0][1]
  const [fromAt, from] = curve[next - 1]
  const [toAt, to] = curve[next]
  return from + ((to - from) * (at - fromAt)) / (toAt - fromAt)
}

/** Derselbe Verlauf in gleichmäßigen Schritten fürs Ohr: Es hört Verhältnisse, keine Abstände. */
function bend(curve: Curve): Curve {
  const fine: Curve = [curve[0]]
  for (let i = 1; i < curve.length; i++) {
    const [fromAt, from] = curve[i - 1]
    const [toAt, to] = curve[i]
    for (let k = 1; k <= 5; k++) {
      fine.push([fromAt + ((toAt - fromAt) * k) / 5, from * (to / from) ** (k / 5)])
    }
  }
  return fine
}

/** Dezibel in Lautstärke, 0 = unverändert */
const db = (value: number) => 10 ** (value / 20)
const loudness = (curve: Curve): Curve => bend(curve.map(([at, value]) => [at, db(value)]))

/**
 * Führt einen Regler einen Verlauf entlang. Er beginnt immer dort, wo der Regler gerade steht, und ist
 * nach `soft` Sekunden auf dem Verlauf. So knackt nichts, auch nicht mitten in einem Abschnitt.
 */
type Dial = (curve: Curve, into?: number, soft?: number) => void

function dialOf(audio: BaseAudioContext, param: AudioParam, start: number): Dial {
  // Selbst gerechnet, denn nicht jedes Gerät meldet unterwegs genau, wo ein Regler steht.
  let path: Curve = [[0, start]]
  param.setValueAtTime(start, 0)
  return (curve, into = 0, soft = 0.08) => {
    const now = audio.currentTime
    const from = valueOf(path, now)
    const first = into + soft
    path = [
      [now, from],
      [now + soft, valueOf(curve, first)],
      ...curve
        .filter(([at]) => at > first)
        .map(([at, value]): [number, number] => [now + at - into, value]),
    ]
    param.cancelScheduledValues(now)
    param.setValueAtTime(from, now)
    for (const [at, value] of path.slice(1)) param.linearRampToValueAtTime(value, at)
  }
}

/** Hall eines Tonkrugs: weiches Rauschen, das in gut einer Sekunde verklingt */
function jarOf(audio: BaseAudioContext): AudioBuffer {
  const rate = audio.sampleRate
  const buffer = audio.createBuffer(2, Math.floor(1.6 * rate), rate)
  const dark = 1 - Math.exp((-2 * Math.PI * 1900) / rate)
  const thin = 1 - Math.exp((-2 * Math.PI * 500) / rate)
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side)
    let low = 0
    let lower = 0
    for (let i = 0; i < data.length; i++) {
      low += dark * (Math.random() * 2 - 1 - low)
      lower += thin * (low - lower)
      data[i] = (low - lower) * Math.exp(-i / rate / 0.23) * Math.min(1, i / rate / 0.01)
    }
  }
  return buffer
}

/** `bedtime` = zum Einschlafen, zu jeder Uhrzeit: leiser und dunkler, und von Atemzug zu Atemzug noch etwas leiser */
export function createBreathSound(audio: BaseAudioContext, bedtime: boolean): BreathSound {
  const gainInto = (target: AudioNode, start: number) => {
    const node = audio.createGain()
    node.connect(target)
    return { node, dial: dialOf(audio, node.gain, start) }
  }
  const filterInto = (target: AudioNode, start: number) => {
    const node = audio.createBiquadFilter()
    node.type = 'lowpass'
    node.Q.value = 0.6
    node.connect(target)
    return { node, dial: dialOf(audio, node.frequency, start) }
  }

  const master = gainInto(audio.destination, 0)
  const seaBus = gainInto(master.node, 0)
  const toneBus = gainInto(master.node, 0)
  /** Wird bei den Übungen zum Einschlafen mit jedem Atemzug etwas leiser */
  const tired = gainInto(toneBus.node, 1)

  // Der Akkord: Jeder Ton besteht aus zwei fast gleichen Schwingungen, das gibt ein ruhiges Schimmern. Der
  // Abstand ist je Ton ein anderer, sonst schwillt der liegende Akkord beim Halten im Takt an und ab.
  const chordLevel = gainInto(tired.node, 0)
  const chordTone = filterInto(chordLevel.node, 700)
  const reed = audio.createPeriodicWave(new Float32Array(REED.length + 1), new Float32Array([0, ...REED]))
  /** Was durchgehend klingt und erst am Ende gestoppt wird */
  const lasting: AudioScheduledSourceNode[] = []
  const voices = CHORD.map(([pitch], i) => {
    const voice = gainInto(chordTone.node, 0)
    for (const [offset, share] of [[0, 1], [[0.31, 0.43, 0.57][i] ?? 0.6, 0.14]]) {
      const source = audio.createOscillator()
      source.setPeriodicWave(reed)
      source.frequency.value = pitch + offset
      const part = audio.createGain()
      part.gain.value = share
      source.connect(part)
      part.connect(voice.node)
      source.start()
      lasting.push(source)
    }
    return voice.dial
  })

  const jar = audio.createConvolver()
  jar.buffer = jarOf(audio)
  jar.connect(tired.node)
  const jarSend = audio.createGain()
  jarSend.gain.value = 0.3
  jarSend.connect(jar)

  /** Einzelne Klänge und Wellen, die geplant sind oder gerade klingen */
  let shots: { source: AudioScheduledSourceNode; at: number }[] = []
  const note = (source: AudioScheduledSourceNode, at: number, until: number) => {
    source.start(at)
    source.stop(until)
    const shot = { source, at }
    shots.push(shot)
    source.onended = () => {
      shots = shots.filter((other) => other !== shot)
    }
  }

  /** Ein Sinuston, der angeschlagen wird und verklingt. `fade` = Zeit, bis er auf gut ein Drittel gefallen ist */
  const strike = (at: number, pitch: number, level: number, attack: number, fade: number, wet: boolean) => {
    const source = audio.createOscillator()
    const gain = audio.createGain()
    source.frequency.value = pitch
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(level, at + attack)
    gain.gain.setTargetAtTime(0, at + attack, fade)
    source.connect(gain)
    gain.connect(tired.node)
    if (wet) gain.connect(jarSend)
    note(source, at, at + attack + fade * 8)
  }

  /**
   * Ein weicher Ton, wie mit Filz angeschlagen. Er kommt langsam und verklingt lange. Nie kürzer oder härter
   * machen, sonst wird daraus wieder ein Signal. Die Oktave darüber trägt ihn auf dem kleinen Lautsprecher.
   */
  const soft = (at: number, pitch: number, level: number, fade: number) => {
    const loud = 0.075 * level * (bedtime ? 0.5 : 1)
    const attack = bedtime ? 0.07 : 0.05
    for (const [ratio, share, length] of [[1, 1, 1], [2, pitch < 300 ? 0.4 : 0.14, 0.6], [3, 0.05, 0.35]]) {
      strike(at, pitch * ratio, loud * share, attack, fade * length, true)
    }
  }

  /** Eine Klangschale: Teiltöne wie gemessen, je zwei dicht beieinander, damit sie langsam schwebt */
  const bowl = (at: number, pitch: number, level: number) => {
    const loud = 0.06 * level * (bedtime ? 0.5 : 1)
    const attack = bedtime ? 0.03 : 0.014
    for (const [ratio, share, fade, beat] of [[1, 1, 1.16, 0.8], [2.662, 0.6, 0.87, 1.2], [4.838, 0.16, 0.43, 0], [7.516, 0.03, 0.2, 0]]) {
      strike(at, pitch * ratio, loud * share, attack, fade, ratio < 3)
      if (beat) strike(at, pitch * ratio + beat, loud * share * 0.35, attack, fade, false)
    }
  }

  let samples: SeaSamples | null = null
  let opened = false
  let gone = false
  let calmLevel: Dial | null = null
  let calmWish: [Curve, number] = [[[0, 0]], 0]
  loadSea().then(
    (loaded) => {
      if (gone) return
      samples = loaded
      const source = audio.createBufferSource()
      source.buffer = loaded.calm
      source.loop = true
      const level = gainInto(seaBus.node, 0)
      source.connect(level.node)
      source.start()
      lasting.push(source)
      calmLevel = level.dial
      calmLevel(...calmWish, 1.5)
    },
    // Ohne Aufnahmen führen die Töne allein.
    () => {},
  )
  const water = (curve: Curve, into: number) => {
    calmWish = [curve, into]
    calmLevel?.(curve, into, 0.4)
  }

  /** Blendet die Welle des letzten Abschnitts aus */
  let leaveWave: ((seconds: number) => void) | null = null
  /** Spielt ein Stück einer Aufnahme ab der Sekunde `from` */
  const wave = (buffer: AudioBuffer, from: number, step: Step, level: Curve, tone: Curve) => {
    const start = Math.max(EDGE, from + step.into)
    if (start > buffer.duration - EDGE - 0.3) return
    const gain = gainInto(seaBus.node, 0)
    const filter = filterInto(gain.node, valueOf(tone, step.into))
    const source = audio.createBufferSource()
    source.buffer = buffer
    source.connect(filter.node)
    const now = audio.currentTime
    const left = buffer.duration - EDGE - start
    source.start(now, start)
    source.stop(now + left)
    const shot = { source, at: now }
    shots.push(shot)
    source.onended = () => {
      shots = shots.filter((other) => other !== shot)
    }
    gain.dial(loudness(level), step.into, 0.12)
    filter.dial(bend(tone), step.into, 0.12)
    leaveWave = (seconds) => {
      gain.dial([[seconds * 0.4, 0.25 * valueOf(loudness(level), step.length)], [seconds, 0]], 0, seconds * 0.4)
      filter.dial([[0, 600]], 0, seconds)
    }
  }

  /** Ein Verlauf für einen Ton des Akkords, der bei `at` kommt oder geht */
  const change = (i: number, at: number, seconds: number, comes: boolean): Curve => {
    const level = CHORD[i][1]
    return [[at, comes ? 0 : level], [at + seconds, comes ? level : 0]]
  }
  const bright = (hertz: number) => (bedtime ? Math.min(1500, hertz * 0.75) : hertz)

  const play = (step: Step) => {
    const { part, length, into, round, next } = step
    const now = audio.currentTime
    const at = (second: number) => now + second - into
    // Was vom letzten Abschnitt noch nicht dran war, fällt weg. Das passiert, wenn der Ton unterbrochen war.
    for (const { source, at: planned } of shots) if (planned > now + 0.03) source.stop(now)
    /** Ab hier ist es zu spät für einen Klang, der am Anfang des Abschnitts stehen sollte. */
    const late = (second: number) => second < into - 0.15

    master.dial([[0, 1]])
    tired.dial([[0, bedtime ? db(-0.4 * round) : 1]], 0, 1)
    leaveWave?.(part === 'full' || part === 'empty' ? 1.5 : 0.7)
    leaveWave = null

    const steps = (length - 1) / 4
    const chord = (level: Curve, tone: Curve, soft: number) => {
      const loud = 0.07 * (bedtime ? 0.5 : 1)
      chordLevel.dial(level.map(([second, value]) => [second, value * loud]), into, soft)
      chordTone.dial(tone.map(([second, hertz]) => [second, bright(hertz)]), into, soft)
    }

    if (part === 'before') {
      // Der Ton wird erst mit dem Tipp geöffnet und braucht je nach Gerät einen Moment.
      if (into < 1) bowl(at(into + 0.05), BOWL_FRAME, 0.8)
      chord([[0, 0]], [[0, 700]], 0.3)
      water([[0, 0], [2, db(-20)]], into)
    }

    if (part === 'in') {
      const fade = Math.min(0.9, steps * 1.1)
      // Die ersten beiden Töne sind sofort zu hören, damit der Beginn klar ist.
      voices.forEach((dial, i) => dial(change(i, Math.max(0, i - 1) * steps, i < 2 ? 0.4 : fade, true), into, 0.12))
      // Kommt gleich der nächste Atemzug, gibt der Akkord kurz nach, damit man die zwei Töne davor hört.
      const last: Curve = next === 'out' ? [[length - 2, 0.8], [length - 1.1, 0.3], [length, 0.3]] : [[length, 0.95]]
      chord([[0, bedtime ? 0.12 : 0.06], [bedtime ? 0.3 : 0.4, bedtime ? 0.45 : 0.25], ...last], [[0, 700], [length, 2200]], 0.12)
      water([[0, db(-22)], [length, db(-24)]], into)
      if (samples) {
        const pick = round % samples.swells.length
        const top = SWELL_TOPS[pick]
        wave(
          samples.swells[pick],
          top - length,
          step,
          [[0, -27], [length * 0.25, -20], [length * 0.5, -13], [length * 0.75, bedtime ? -10 : -7], [length, bedtime ? -7 : -3]],
          [[0, 450], [length * 0.6, 1300], [length, 3600]],
        )
      }
    }

    if (part === 'full') {
      voices.forEach((dial, i) => {
        if (CHORD[i][0] === SOFT_FULL) dial([[0, 0]], into, 0.1)
        else dial([[0, CHORD[i][1]], [1.1, REST.includes(i) ? CHORD[i][1] : 0]], into, 0.5)
      })
      // Der Akkord sinkt zurück und bleibt liegen: Die Lunge ist voll. Zum Schluss lässt er los.
      const rest = bedtime ? 0.56 : 0.48
      const lets = Math.max(1.3, length - 1.2)
      chord([[0, 0.9], [0.3, 0.55], [1.2, rest], [lets, rest], [length, rest * 0.4]], [[0, 2000], [1.2, 850]], 0.12)
      if (!late(0)) soft(at(Math.max(into, 0.01)), SOFT_FULL, 1, 0.9)
      water([[0, db(-24)], [length, db(-23)]], into)
    }

    if (part === 'out') {
      if (!late(0)) bowl(at(Math.max(into, 0.01)), BOWL_OUT, 1)
      // Der Akkord ist sofort da und verschwindet dann von oben nach unten. Nur der Ton, den auch die Schale
      // hat, setzt erst nach ihrem Schlag ein: Zusammen löschen sie sich je nach Zufall teilweise aus.
      voices.forEach((dial, i) => {
        const goes = i === 5 ? 0.3 : i === 0 ? length - 0.6 : (5 - i) * steps
        const fades = change(i, goes, i === 0 ? 0.6 : 0.9, false)
        const waits: Curve = CHORD[i][0] === BOWL_OUT && goes > 1.6 ? [[0.9, 0], [1.6, CHORD[i][1]]] : []
        dial([...waits, ...fades], into, 0.2)
      })
      chord([[0, 0.3], [0.25, 0.6], [length, 0.1]], [[0, 1900], [length, 700]], 0.12)
      water([[0, db(-24)], [length * 0.6, db(-23)], [length, db(-21)]], into)
      if (samples) {
        // Nur Wellen, die bis zum Ende des Ausatmens reichen
        const long = samples.waves.filter((buffer) => buffer.duration > length + 2 * EDGE + 0.4)
        // Zum Einschlafen bricht die Welle weicher.
        const rise = bedtime ? 0.9 : 0.45
        const buffer = (long.length ? long : samples.waves)[round % (long.length || samples.waves.length)]
        wave(
          buffer,
          EDGE,
          step,
          bedtime
            ? [[0, -18], [rise, -6], [length * 0.25, -7], [length * 0.45, -11], [length * 0.75, -17], [length, -24]]
            : [[0, -14], [rise, 0], [length * 0.25, -1.5], [length * 0.45, -8], [length * 0.75, -15], [length, -24]],
          [[0, bedtime ? 2500 : 5000], [rise, bedtime ? 6000 : 9000], [length * 0.5, bedtime ? 4500 : 6000], [length, 2600]],
        )
      }
    }

    if (part === 'empty') {
      voices.forEach((dial) => dial([[0.4, 0]], into, 0.3))
      chord([[0.4, 0]], [[0.4, 700]], 0.3)
      water([[0, db(-21)], [length, db(-23)]], into)
      // Ist das Halten kurz, gehört es den zwei Tönen vor dem Einatmen. Drei Töne wären wieder ein Takt.
      if (!late(0) && length >= SHORT_HOLD) soft(at(Math.max(into, 0.01)), SOFT_EMPTY, 1.1, 0.9)
    }

    // Zwei weiche Töne, bevor sich der Atem bewegt: Vor dem Ausatmen fallen sie, vor dem Einatmen steigen sie.
    if (next === 'in' || next === 'out') {
      const pair = next === 'out' ? [SOFT_HIGH, SOFT_LOW] : [SOFT_LOW, SOFT_HIGH]
      // Über Akkord und Welle brauchen sie mehr, in der Stille reicht wenig.
      const loud = { before: 0.75, in: 1.2, full: 0.75, out: 0.6, empty: 0.5 }[part]
      pair.forEach((pitch, i) => {
        const second = length - 1.1 + i * 0.55
        if (!late(second)) soft(at(Math.max(into, second)), pitch, loud, 0.3)
      })
    }
  }

  const hush = (seconds: number) => {
    master.dial([[0, 0]], 0, seconds)
    for (const { source } of shots) source.stop(audio.currentTime + seconds + 0.05)
    leaveWave = null
  }

  return {
    play,
    hush,
    set(sea, tones) {
      // Beim ersten Mal schnell, sonst fehlt der Schale zum Start der Anschlag.
      const soft = opened ? 0.6 : 0.08
      opened = true
      seaBus.dial([[0, sea ? SEA * (bedtime ? 0.7 : 1) : 0]], 0, soft)
      toneBus.dial([[0, tones ? TONES : 0]], 0, soft)
    },
    end() {
      const now = audio.currentTime
      leaveWave?.(2)
      leaveWave = null
      chordLevel.dial([[0, 0]], 0, 0.6)
      bowl(now + 0.02, BOWL_FRAME, 0.9)
      bowl(now + 1.52, BOWL_FRAME, 0.75)
      water([[1, db(-18)], [END_SECONDS * 0.6, db(-26)], [END_SECONDS, 0]], 0)
    },
    stop(seconds) {
      gone = true
      hush(seconds)
      for (const source of lasting) source.stop(audio.currentTime + seconds + 0.1)
    },
  }
}
