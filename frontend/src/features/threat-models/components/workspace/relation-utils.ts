/** Wording for model relationships, from this model's side. */

import type { LabeledValue } from '@/types/domain'
import type { ModelRelationType, RelatedModel } from '@/features/threat-models/types/core'

export const MODEL_RELATION_TYPES: LabeledValue<ModelRelationType>[] = [
  { value: 'related-to', label: 'is related to' },
  { value: 'depends-on', label: 'depends on' },
  { value: 'superseded-by', label: 'is superseded by' },
]

export function relationTypeLabel(relationType: ModelRelationType): string {
  return MODEL_RELATION_TYPES.find((option) => option.value === relationType)?.label ?? relationType
}

/** The sentence for one relationship, read from this model's side. */
export function relationSentence(relationship: RelatedModel): string {
  const label = relationTypeLabel(relationship.relationType)
  if (relationship.direction === 'outgoing') return `This model ${label} ${relationship.model.name}`
  return `${relationship.model.name} ${label} this model`
}
