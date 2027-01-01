/**
 * Example text for the use case and abuse case forms, shown as placeholders.
 * One running example (an online shop), so the fields read as one story: the
 * use case "Place an order" and its abuse case "Card testing at checkout".
 * An abuse case's steps mirror the use case's steps; it is misuse of the
 * feature in the use case's own terms, not the attacker's wider operation.
 */

import i18n from '@/i18n'

export const USE_CASE_EXAMPLES = {
  get name() {
    return i18n.t('threat-models:useCaseExamples.name')
  },
  get description() {
    return i18n.t('threat-models:useCaseExamples.description')
  },
  get mainFlow() {
    return [
      i18n.t('threat-models:useCaseExamples.mainFlow.item1'),
      i18n.t('threat-models:useCaseExamples.mainFlow.item2'),
      i18n.t('threat-models:useCaseExamples.mainFlow.item3'),
    ]
  },
  get preconditions() {
    return [
      i18n.t('threat-models:useCaseExamples.preconditions.item1'),
      i18n.t('threat-models:useCaseExamples.preconditions.item2'),
    ]
  },
  get postconditions() {
    return [
      i18n.t('threat-models:useCaseExamples.postconditions.item1'),
      i18n.t('threat-models:useCaseExamples.postconditions.item2'),
    ]
  },
  get successCriteria() {
    return [
      i18n.t('threat-models:useCaseExamples.successCriteria.item1'),
    ]
  },
  alternativeFlow: {
    get name() {
      return i18n.t('threat-models:useCaseExamples.alternativeFlow')
    },
    get condition() {
      return i18n.t('threat-models:useCaseExamples.alternativeFlowCondition')
    },
    get description() {
      return i18n.t('threat-models:useCaseExamples.alternativeFlowDescription')
    },
    get steps() {
      return [
        i18n.t('threat-models:useCaseExamples.alternativeFlowSteps.item1'),
        i18n.t('threat-models:useCaseExamples.alternativeFlowSteps.item2'),
      ]
    },
  },
  exception: {
    get name() {
      return i18n.t('threat-models:useCaseExamples.exception')
    },
    get condition() {
      return i18n.t('threat-models:useCaseExamples.exceptionCondition')
    },
    get description() {
      return i18n.t('threat-models:useCaseExamples.exceptionDescription')
    },
    get handling() {
      return i18n.t('threat-models:useCaseExamples.exceptionHandling')
    },
  },
}

export const ABUSE_CASE_EXAMPLES = {
  get name() {
    return i18n.t('threat-models:abuseCaseExamples.name')
  },
  get description() {
    return i18n.t('threat-models:abuseCaseExamples.description')
  },
  get preconditions() {
    return [
      i18n.t('threat-models:abuseCaseExamples.preconditions.item1'),
    ]
  },
  get mainFlow() {
    return [
      i18n.t('threat-models:abuseCaseExamples.mainFlow.item1'),
      i18n.t('threat-models:abuseCaseExamples.mainFlow.item2'),
      i18n.t('threat-models:abuseCaseExamples.mainFlow.item3'),
    ]
  },
  get detectionOpportunities() {
    return [
      i18n.t('threat-models:abuseCaseExamples.detectionOpportunities.item1'),
      i18n.t('threat-models:abuseCaseExamples.detectionOpportunities.item2'),
    ]
  },
}

/** What an abuse case is, and how it relates to threats. */
export const abuseCaseHelp = () => i18n.t('threat-models:abuseCaseExamples.whatItIs')

/** The placeholder for row `index`: its own example, else the last one's hint. */
export function placeholderFor(placeholders: string[] | undefined, index: number, fallback?: string): string | undefined {
  if (placeholders && index < placeholders.length) return placeholders[index]
  return fallback
}
