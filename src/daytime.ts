import { useEffect, useState } from 'react'
import { daytimeAt, type Daytime } from './breathing'
import { startOfDay } from './format'

/** So oft wird nachgesehen, ob eine andere Tageszeit oder ein neuer Tag begonnen hat. */
const LOOK_MS = 60_000

/** Ein Wert, der an der Uhr hängt. Er wechselt auch, wenn die App offen bleibt oder später wieder aufgeht. */
function useClock<T extends string | number>(read: () => T): T {
  const [value, setValue] = useState(read)
  useEffect(() => {
    const look = () => setValue(read)
    look()
    const timer = window.setInterval(look, LOOK_MS)
    document.addEventListener('visibilitychange', look)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [read])
  return value
}

const daytimeNow = () => daytimeAt(Date.now())
const today = () => startOfDay(Date.now())

/** Die Tageszeit jetzt */
export const useDaytime = (): Daytime => useClock(daytimeNow)

/** Der Beginn des heutigen Tages. Wer ihn benutzt, zeichnet an jedem neuen Tag neu, mit allem, was darin steht. */
export const useToday = (): number => useClock(today)
