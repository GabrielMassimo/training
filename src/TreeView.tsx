import { lazy, Suspense, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Daytime } from './breathing'
import { Guard } from './Guard'
import { loadTree, POINTS_PER_SHOOT } from './points'
import { Terrace } from './Terrace'

// Der Baum in 3D lädt erst, wenn er gebraucht wird.
const TreeStage = lazy(() => import('./TreeStage').then((m) => ({ default: m.TreeStage })))

/** So lange steht der Baum erst still, bevor er wächst: Man soll sehen, wie er vorher war. */
const GROW_DELAY_MS = 1100

interface Props {
  daytime: Daytime
  /** So viele Punkte und Blüten kamen gerade dazu: Der Baum wächst vor den Augen. */
  gained?: { points: number; blooms: number }
}

/** Der Baum auf seiner Terrasse. Er füllt seinen Rahmen und lässt sich drehen. */
export function TreeView({ daytime, gained }: Props) {
  const tree = useLiveQuery(loadTree, [])
  const [failed, setFailed] = useState(false)

  return (
    <Terrace daytime={daytime}>
      {tree && !failed && (
        <Guard onFail={() => setFailed(true)}>
          <Suspense fallback={null}>
            <TreeStage
              shoots={tree.points / POINTS_PER_SHOOT}
              blooms={tree.blooms}
              from={
                gained && {
                  shoots: Math.max(0, tree.points - gained.points) / POINTS_PER_SHOOT,
                  blooms: Math.max(0, tree.blooms - gained.blooms),
                }
              }
              startDelay={GROW_DELAY_MS}
              daytime={daytime}
              onFail={() => setFailed(true)}
            />
          </Suspense>
        </Guard>
      )}
    </Terrace>
  )
}
