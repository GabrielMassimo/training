// Die Stufen des Baums in Worten. Sie sagen nur, wie der Baum gerade aussieht, und bedeuten sonst nichts.

const STAGES: [from: number, name: string][] = [
  [0, 'Keim'],
  [1, 'Trieb'],
  [3, 'Junge Pflanze'],
  [8, 'Bäumchen'],
  [20, 'Junger Baum'],
  [50, 'Bonsai'],
  [100, 'Alter Bonsai'],
  [200, 'Alter Baum'],
  [365, 'Ehrwürdiger Baum'],
]

const stageAt = (trainings: number) => {
  let at = 0
  while (at + 1 < STAGES.length && STAGES[at + 1][0] <= trainings) at++
  return at
}

/** Wie der Baum bei so vielen Trainings heißt */
export const stageName = (trainings: number) => STAGES[stageAt(trainings)][1]

/** Die nächste Stufe und wie viele Trainings bis dahin fehlen. null = Er hat die letzte erreicht. */
export function nextStage(trainings: number): { name: string; missing: number } | null {
  const next = STAGES[stageAt(trainings) + 1]
  return next ? { name: next[1], missing: next[0] - trainings } : null
}
