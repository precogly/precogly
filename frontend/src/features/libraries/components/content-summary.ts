import i18n from '@/i18n'
import type { PackContentSummary } from '@/features/libraries/types/packs'

/** "3 threats, 1 requirement set", or empty. */
export function contentSummaryLine(summary: PackContentSummary): string {
  const kinds: Array<[number, string]> = [
    [
      summary.components,
      i18n.t('libraries:packContents.components', { count: summary.components }),
    ],
    [summary.threats, i18n.t('libraries:packContents.threats', { count: summary.threats })],
    [
      summary.countermeasures,
      i18n.t('libraries:packContents.countermeasures', { count: summary.countermeasures }),
    ],
    [
      summary.frameworks,
      i18n.t('libraries:packContents.requirementSets', { count: summary.frameworks }),
    ],
    [summary.templates, i18n.t('libraries:packContents.templates', { count: summary.templates })],
    [
      summary.taxonomies,
      i18n.t('libraries:packContents.taxonomies', { count: summary.taxonomies }),
    ],
  ]
  return kinds
    .filter(([count]) => count > 0)
    .map(([, words]) => words)
    .join(', ')
}
