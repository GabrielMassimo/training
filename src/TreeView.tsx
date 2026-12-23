import { lazy, Suspense, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Guard } from './Guard'
import { loadTree } from './queries'
import { nextStage, stageName } from './tree/stages'

// Der Baum in 3D lädt erst, wenn er gebraucht wird.
const TreeStage = lazy(() => import('./TreeStage').then((m) => ({ default: m.TreeStage })))

const trainingsText = (n: number) => (n === 1 ? 'einem Training' : `${n} Trainings`)

/**
 * Der Baum, der mit jedem Training wächst. Im Verlauf steht er still da, nach einem Training (`grows`)
 * treibt er vor den Augen einen neuen Zweig, bei einem neuen Bestwert (`record`) dazu eine Blüte.
 */
export function TreeView({ grows = false, record = false }: { grows?: boolean; record?: boolean }) {
  const tree = useLiveQuery(loadTree, [])
  const [failed, setFailed] = useState(false)
  if (failed) return null
  const next = tree ? nextStage(tree.trainings) : null

  return (
    <section className="wn-grown" aria-label="Dein Baum">
      <div className="wn-grown__stage">
        {tree && (
          <Guard onFail={() => setFailed(true)}>
            <Suspense fallback={null}>
              <TreeStage
                trainings={tree.trainings}
                records={tree.records}
                grow={grows}
                grewRecord={record}
                startDelay={grows ? 1100 : 0}
                onFail={() => setFailed(true)}
              />
            </Suspense>
          </Guard>
        )}
      </div>
      <p className="wn-detail">
        {tree && stageName(tree.trainings)}
        {next && `\u00a0· nächste Stufe in ${trainingsText(next.missing)}`}
      </p>
    </section>
  )
}
