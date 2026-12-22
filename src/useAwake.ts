import { useEffect } from 'react'

/**
 * Hält den Bildschirm an, solange die Zeit läuft. Kann das Gerät das nicht, passiert nichts:
 * Dann schaltet sich der Bildschirm wie gewohnt ab, und der Timer hält an. Gemeinsam für
 * Dehnen und Atmen.
 */
export function useAwake(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let gone = false
    const request = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (gone) void next.release()
        else lock = next
      } catch {
        // Zum Beispiel im Stromsparmodus. Der Timer läuft trotzdem.
      }
    }
    void request()
    // Geht die App in den Hintergrund, gibt das iPhone den Bildschirm frei. Danach neu anfragen.
    const back = () => {
      if (document.visibilityState === 'visible') void request()
    }
    document.addEventListener('visibilitychange', back)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', back)
      void lock?.release().catch(() => {})
    }
  }, [active])
}
