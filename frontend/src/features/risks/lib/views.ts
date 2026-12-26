/** /portfolio/12/risk-assessments[/risks|/assessments][/31] */

export type RiskTabView =
  | { list: 'risks'; riskId?: number }
  | { list: 'assessments'; assessmentId?: number }

export function riskTabView(view: string | undefined, rowId: string | undefined): RiskTabView {
  const id = rowId && /^\d+$/.test(rowId) ? Number(rowId) : undefined
  if (view === 'assessments') return { list: 'assessments', assessmentId: id }
  return { list: 'risks', riskId: id }
}

const tabPath = (itemId: number) => `/portfolio/${itemId}/risk-assessments`

export const riskPath = (itemId: number, riskId: number) => `${tabPath(itemId)}/risks/${riskId}`
export const assessmentPath = (itemId: number, assessmentId: number) =>
  `${tabPath(itemId)}/assessments/${assessmentId}`
export const riskListPath = (itemId: number) => `${tabPath(itemId)}/risks`
export const assessmentListPath = (itemId: number) => `${tabPath(itemId)}/assessments`
