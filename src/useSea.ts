import { useEffect, useRef } from 'react'
import { createSea, type Sea, type SeaPhase } from './sea'
import { soundContext } from './tone'

/**
 * Das Meeresrauschen zu einer Atemübung (src/sea.ts). `follow` läuft bei jedem Bild mit und stellt
 * das Rauschen nur um, wenn ein neuer Abschnitt beginnt oder es ein- oder ausgeschaltet wurde.
 */
export function useSea(on: boolean) {
  const sea = useRef<Sea | null>(null)
  const playing = useRef(false)
  /** Der Abschnitt, auf den das Rauschen gerade eingestellt ist */
  const heard = useRef('')
  // `follow` wird aus einer Schleife gerufen, die nichts von neuen Einstellungen weiß.
  const wanted = useRef(on)
  wanted.current = on

  const hush = (seconds: number) => {
    if (playing.current) sea.current?.fade(0, seconds)
    playing.current = false
  }

  const follow = (key: string, phase: SeaPhase, seconds: number) => {
    if (!wanted.current) {
      hush(0.8)
      return
    }
    try {
      if (!playing.current) {
        const audio = soundContext()
        if (!audio) return
        sea.current ??= createSea(audio)
        sea.current.fade(1, 2)
        playing.current = true
        heard.current = ''
      }
      if (heard.current !== key) {
        heard.current = key
        sea.current?.breathe(phase, seconds)
      }
    } catch {
      // Ohne Rauschen läuft die Übung genauso.
    }
  }

  useEffect(
    () => () => {
      // Der Ton wird kurz danach freigegeben (`releaseTone`), bis dahin ist die Welle verklungen.
      sea.current?.stop(1.2)
      sea.current = null
      playing.current = false
    },
    [],
  )

  return { follow, hush }
}
