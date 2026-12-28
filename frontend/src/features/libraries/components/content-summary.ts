import type { PackContentSummary } from '@/features/libraries/types/packs'

const NAMES: Array<[keyof PackContentSummary, string, string]> = [
  ['components', 'component', 'components'],
  ['threats', 'threat', 'threats'],
  ['countermeasures', 'countermeasure', 'countermeasures'],
  ['frameworks', 'requirement set', 'requirement sets'],
  ['templates', 'template', 'templates'],
  ['taxonomies', 'taxonomy', 'taxonomies'],
]

/** "3 threats, 1 requirement set", or empty. */
export function contentSummaryLine(summary: PackContentSummary): string {
  return NAMES.filter(([key]) => summary[key] > 0)
    .map(([key, one, many]) => `${summary[key]} ${summary[key] === 1 ? one : many}`)
    .join(', ')
}
