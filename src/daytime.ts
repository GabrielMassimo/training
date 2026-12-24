import { useEffect, useState } from 'react'
import { daytimeAt, type Daytime } from './breathing'

/** So oft wird nachgesehen, ob eine andere Tageszeit begonnen hat. */
const LOOK_MS = 60_000

/** Die Tageszeit jetzt. Sie wechselt auch, wenn die App offen bleibt oder später wieder aufgeht. */
export function useDaytime(): Daytime {
  const [daytime, setDaytime] = useState(() => daytimeAt(Date.now()))
  useEffect(() => {
    const look = () => setDaytime(daytimeAt(Date.now()))
    look()
    const timer = window.setInterval(look, LOOK_MS)
    document.addEventListener('visibilitychange', look)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [])
  return daytime
}
