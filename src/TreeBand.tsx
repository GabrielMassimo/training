import { useLiveQuery } from 'dexie-react-hooks'
import type { Daytime } from './breathing'
import { formatCount, formatPoints } from './format'
import { loadPoints, stageOf } from './points'
import { TreeView } from './TreeView'

interface Props {
  daytime: Daytime
  /** Was gerade dazukam. 0 Punkte heißt: Heute gab es dafür schon welche. null = wird noch gespeichert */
  gained: { points: number; blooms: number } | null
}

/** Der Baum nach einem Training, einer Dehnrunde oder einer Atemübung: Er wächst um das, was gerade dazukam. */
export function TreeBand({ daytime, gained }: Props) {
  const points = useLiveQuery(() => loadPoints(), [])
  // Bis alles gespeichert ist, bleibt der Platz schon frei.
  if (!gained || !points) return <div className="wn-band" />
  const stage = stageOf(points.total)
  const rest = stage.missing
    ? `${gained.points > 0 ? `noch ${formatCount(stage.missing)}` : `Noch ${formatPoints(stage.missing)}`} bis ${stage.upTo}`
    : null

  return (
    <section className={`wn-band is-${daytime}`} aria-label="Dein Baum">
      <TreeView daytime={daytime} gained={gained} />
      <div className="wn-hero__stage">
        <b>{stage.name}</b>
        <span>{[gained.points > 0 ? `+${gained.points} Punkte` : null, rest].filter(Boolean).join('\u00a0· ')}</span>
      </div>
    </section>
  )
}
