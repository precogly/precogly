/** Wording for model relationships, from this model's side. */

import i18n from '@/i18n'
import type { LabeledValue } from '@/types/domain'
import type { ModelRelationType, RelatedModel } from '@/features/threat-models/types/core'

export const MODEL_RELATION_TYPES: LabeledValue<ModelRelationType>[] = [
  { value: 'related-to', get label() { return i18n.t('threat-models:modelRelationTypes.relatedTo') } },
  { value: 'depends-on', get label() { return i18n.t('threat-models:modelRelationTypes.dependsOn') } },
  { value: 'superseded-by', get label() { return i18n.t('threat-models:modelRelationTypes.supersededBy') } },
]

export function relationTypeLabel(relationType: ModelRelationType): string {
  return MODEL_RELATION_TYPES.find((option) => option.value === relationType)?.label ?? relationType
}

/** The sentence for one relationship, read from this model's side. */
export function relationSentence(relationship: RelatedModel): string {
  const label = relationTypeLabel(relationship.relationType)
  if (relationship.direction === 'outgoing') return i18n.t('threat-models:relationUtils.thisModel', { label, name: relationship.model.name })
  return i18n.t('threat-models:relationUtils.otherToThisModel', { name: relationship.model.name, label })
}
