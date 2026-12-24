import { lazy, Suspense, useState } from 'react'
import { daysSince, formatDaysAgo } from './format'
import { Guard } from './Guard'
import { REGIONS, type Region } from './muscles'
import { MUSCLE_DAYS, type MuscleWork } from './queries'

// Die 3D-Figur lädt erst, wenn die Statistik offen ist.
const BodyStage = lazy(() => import('./BodyStage').then((m) => ({ default: m.BodyStage })))

/**
 * Trainierte Muskeln in der Statistik: links die Figur, daneben die Körperbereiche mit dem Tag, an dem
 * sie zuletzt dran waren. Ein Tipp auf einen Bereich dreht die Figur dorthin, ein zweiter lässt sie los.
 * Umgekehrt wählt ein Tipp auf den Körper den Bereich in der Liste.
 */
export function MuscleView({ work }: { work: MuscleWork }) {
  const [focus, setFocus] = useState<Region | null>(null)
  const [plain, setPlain] = useState(false)
  const now = Date.now()

  return (
    <section className="wn-chartbox wn-muscles">
      <h2 className="wn-label">Trainierte Muskeln</h2>
      <p className="wn-detail">Letzte {MUSCLE_DAYS} Tage</p>
      <div className={plain ? 'wn-muscles__both is-plain' : 'wn-muscles__both'}>
        {!plain && (
          <div className="wn-muscles__figure">
            <Guard onFail={() => setPlain(true)}>
              <Suspense fallback={null}>
                <BodyStage
                  levels={work.levels}
                  focus={focus}
                  onPick={setFocus}
                  onFail={() => setPlain(true)}
                />
              </Suspense>
            </Guard>
          </div>
        )}
        <ul className="wn-muscles__list">
          {REGIONS.map(({ id, name, muscles }) => {
            const last = work.last.get(id)
            const recent = last !== undefined && daysSince(last, now) < MUSCLE_DAYS
            // Die Figur zeigt auch, was nur mitgeholfen hat, dann passte „noch nie" nicht dazu.
            const never = muscles.some((m) => work.levels[m] > 0) ? 'half mit' : 'noch nie'
            return (
              <li key={id}>
                <button
                  type="button"
                  aria-pressed={focus === id}
                  onClick={() => setFocus(focus === id ? null : id)}
                >
                  <span className="wn-name">{name}</span>
                  <span className={recent ? 'wn-detail is-recent' : 'wn-detail'}>
                    {last === undefined ? never : formatDaysAgo(last, now)}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
