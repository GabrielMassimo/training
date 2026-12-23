import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft } from 'lucide-react'
import { poseOf } from '../poses'
import { loadToday } from '../queries'
import { PLANS, type StretchPlan } from '../stretching'

/** Auswahl der Dehnrunden. Wer heute trainiert hat, findet die passende Runde oben. */
export function StretchPlans({
  onBack,
  onStart,
}: {
  onBack: () => void
  onStart: (plan: StretchPlan) => void
}) {
  // undefined = wird noch geladen, null = heute noch nicht trainiert
  const today = useLiveQuery(loadToday, [])
  if (today === undefined) return null
  const fits = (plan: StretchPlan) => plan.after !== undefined && plan.after === today
  const plans = [...PLANS].sort((a, b) => Number(fits(b)) - Number(fits(a)))

  return (
    <main className="wn wn-page">
      <button type="button" className="wn-back" onClick={onBack}>
        <ChevronLeft size={24} strokeWidth={1.5} aria-hidden="true" />
        Start
      </button>

      <header className="wn-page-head">
        <h1 className="wn-title">Dehnen</h1>
      </header>

      <ul className="wn-br-list">
        {plans.map((plan) => (
          <li key={plan.id}>
            <div className="wn-weight">
              <div className="wn-copy">
                <h2 className="wn-label">{plan.name}</h2>
                <p className="wn-detail">
                  {`${fits(plan) ? 'Passt zu heute' : plan.when}\u00a0· rund ${plan.minutes} Minuten`}
                </p>
              </div>
              <button type="button" onClick={() => onStart(plan)} aria-label={`${plan.name} starten`}>
                Starten
              </button>
            </div>
            <ol className="wn-poses" tabIndex={0} aria-label={`Übungen: ${plan.name}`}>
              {plan.stretches.map((stretch) => (
                <li key={stretch.id}>
                  <img src={poseOf(stretch.id)} alt="" width="118" height="92" />
                  <span>{stretch.name}</span>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ul>
    </main>
  )
}
