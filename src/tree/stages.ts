// Die Stufen des Baums in Worten. Sie sagen nur, wie der Baum gerade aussieht, und bedeuten sonst nichts.

const STAGES: [fromShoots: number, name: string, upTo: string][] = [
  [0, 'Keim', 'zum Keim'],
  [1, 'Trieb', 'zum Trieb'],
  [3, 'Junge Pflanze', 'zur jungen Pflanze'],
  [8, 'Bäumchen', 'zum Bäumchen'],
  [20, 'Junger Baum', 'zum jungen Baum'],
  [50, 'Bonsai', 'zum Bonsai'],
  [100, 'Alter Bonsai', 'zum alten Bonsai'],
  [200, 'Alter Baum', 'zum alten Baum'],
  [365, 'Ehrwürdiger Baum', 'zum ehrwürdigen Baum'],
]

const stageAt = (shoots: number) => {
  let at = 0
  while (at + 1 < STAGES.length && STAGES[at + 1][0] <= shoots) at++
  return at
}

/** Wie der Baum mit so vielen Trieben heißt */
export const stageName = (shoots: number) => STAGES[stageAt(shoots)][1]

/** Die nächste Stufe („zum Bäumchen") und wie viele Triebe bis dahin fehlen. null = Er hat die letzte erreicht. */
export function nextStage(shoots: number): { upTo: string; missing: number } | null {
  const next = STAGES[stageAt(shoots) + 1]
  return next ? { upTo: next[2], missing: next[0] - shoots } : null
}
