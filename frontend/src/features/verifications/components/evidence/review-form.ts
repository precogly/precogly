import type { EvidenceTarget, Outcome, ReviewResult } from '../../types/evidence'

export type ReviewAnswers = Record<number, { outcome?: Outcome; comment?: string }>

/** Every target needs a result, and a failure says what does not work. */
export function isReviewComplete(targets: EvidenceTarget[], answers: ReviewAnswers): boolean {
  return targets.every((target) => {
    const answer = answers[target.id]
    return answer?.outcome === 'pass' || (answer?.outcome === 'fail' && !!answer.comment?.trim())
  })
}

export function reviewResults(targets: EvidenceTarget[], answers: ReviewAnswers): ReviewResult[] {
  return targets.map((target) => ({
    target: target.id,
    outcome: answers[target.id]?.outcome as Outcome,
    comment: answers[target.id]?.comment?.trim() ?? '',
  }))
}
