import { useState } from 'react'
import { Dialog } from './Dialog'
import { formatCount, formatPoints } from './format'
import { POINTS_BREATH, POINTS_PER_SHOOT, POINTS_STRETCH, stageOf, type Points } from './points'
import { WEEK_GOAL } from './queries'
import { POINTS_GOAL, POINTS_PER_WEEK, POINTS_TRAINING, POINTS_WEEKS_MAX } from './streak'

/**
 * Unter dem Baum der Startseite: seine Stufe und was bis zur nächsten fehlt. Ein Tipp öffnet das Fenster mit den
 * Punkten und wofür es sie gibt. Welche Stufen noch kommen, verrät es nicht.
 */
export function TreeInfo({ points }: { points: Points }) {
  const [open, setOpen] = useState(false)
  const stage = stageOf(points.total)
  const missing = stage.missing ? `Noch ${formatPoints(stage.missing)} bis ${stage.upTo}` : 'Er wächst weiter'

  return (
    <>
      <button type="button" className="wn-hero__stage" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <b>{stage.name}</b>
        <span>{missing}</span>
      </button>

      {open && (
        <Dialog title={stage.name} eyebrow="Dein Baum" onClose={() => setOpen(false)}>
          <dl className="wn-rows">
            <div>
              <dt>Training</dt>
              <dd>{formatCount(points.training)}</dd>
            </div>
            <div>
              <dt>Dehnen</dt>
              <dd>{formatCount(points.stretch)}</dd>
            </div>
            <div>
              <dt>Atmen</dt>
              <dd>{formatCount(points.breath)}</dd>
            </div>
            <div>
              <dt>Punkte gesamt</dt>
              <dd>{formatCount(points.total)}</dd>
            </div>
          </dl>

          <p>{missing}.</p>

          <h3>So wächst er</h3>
          <ul className="wn-rules">
            <li>
              {POINTS_PER_SHOOT} Punkte sind ein neuer Trieb. Ein Training mit neuem Bestwert bringt dazu eine Blüte.
            </li>
            <li>
              Jedes Training bringt {POINTS_TRAINING} Punkte, dazu {POINTS_PER_WEEK} für jede Woche, die deine Serie
              vorher schon gedauert hat (höchstens {POINTS_WEEKS_MAX}). Das Wochenziel von {WEEK_GOAL} Trainings bringt {POINTS_GOAL} extra.
            </li>
            <li>
              Dehnen bringt {POINTS_STRETCH} Punkte, eine Atemübung {POINTS_BREATH}, beides einmal am Tag.
            </li>
            <li>Machst du Pause, wartet er auf dich.</li>
          </ul>
        </Dialog>
      )}
    </>
  )
}
