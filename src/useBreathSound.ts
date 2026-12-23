import { useEffect, useRef } from 'react'
import { createBreathSound, type BreathSound, type Step } from './breathSound'
import { soundContext, soundOverMute, unlockTone } from './tone'

/** Unter diesen Namen merkt sich das Gerät, ob Meer und Töne aus sind. */
export const SEA_SWITCH = 'atmen-meer'
export const TONES_SWITCH = 'atmen-toene'

/** Steht ein Schalter auf an? Ohne gemerkte Wahl ist er es. */
export function switchOn(key: string): boolean {
  try {
    return localStorage.getItem(key) !== 'aus'
  } catch {
    return true
  }
}

/** Ist beim Atmen überhaupt etwas zu hören? */
export const breathSoundOn = () => switchOn(SEA_SWITCH) || switchOn(TONES_SWITCH)

/**
 * Der Klang zu einer Atemübung (src/breathSound.ts). `follow` läuft bei jedem Bild mit und spielt nur
 * dann etwas Neues, wenn ein Abschnitt beginnt, die Übung weitergeht oder der Ton eingeschaltet wurde.
 */
export function useBreathSound(bedtime: boolean, sea: boolean, tones: boolean) {
  const sound = useRef<BreathSound | null>(null)
  const playing = useRef(false)
  /** Der Abschnitt, der gerade zu hören ist */
  const heard = useRef('')
  /** Wann zuletzt versucht wurde, den Ton zu wecken */
  const woken = useRef(-Infinity)
  // `follow` wird aus einer Schleife gerufen, die nichts von neuen Einstellungen weiß.
  const wanted = useRef({ sea, tones })
  wanted.current = { sea, tones }

  const hush = (seconds: number) => {
    if (playing.current) sound.current?.hush(seconds)
    playing.current = false
  }

  const follow = (key: string, step: Step) => {
    if (!wanted.current.sea && !wanted.current.tones) {
      hush(0.6)
      return
    }
    const audio = soundContext()
    if (!audio) {
      // Noch nicht bereit, oder das iPhone hat den Ton angehalten (Anruf, Siri). Wer die Augen zu hat,
      // merkt das nicht: Deshalb wird er von hier geweckt und setzt dann mitten im Abschnitt ein.
      // `playing` bleibt stehen: Kommt jetzt eine Pause, muss `hush` den alten Klang noch ausblenden.
      heard.current = ''
      if (performance.now() - woken.current > 1000) {
        woken.current = performance.now()
        unlockTone()
      }
      return
    }
    if (playing.current && heard.current === key) return
    try {
      if (!sound.current) {
        sound.current = createBreathSound(audio, bedtime)
        sound.current.set(wanted.current.sea, wanted.current.tones)
      }
      playing.current = true
      heard.current = key
      sound.current.play(step)
    } catch {
      // Ohne Klang läuft die Übung genauso.
    }
  }

  /** Die Übung ist zu Ende: Zwei Schläge der Schale, dann klingt alles aus. */
  const finish = () => {
    // Hat das iPhone den Ton gerade angehalten, kämen die Schläge irgendwann später. Dann lieber still.
    if (playing.current && soundContext()) sound.current?.end()
    else hush(0.1)
    playing.current = false
    heard.current = ''
  }

  useEffect(() => {
    sound.current?.set(sea, tones)
    soundOverMute(sea || tones)
  }, [sea, tones])

  useEffect(
    () => () => {
      // Der Ton wird kurz danach freigegeben (`releaseTone`), bis dahin ist alles verklungen.
      sound.current?.stop(1.2)
      sound.current = null
      playing.current = false
    },
    [],
  )

  return { follow, hush, finish }
}
