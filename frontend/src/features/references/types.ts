/** backend/apps/references/serializers.py */

import i18n from '@/i18n'

export type ReferenceRelation = 'same-as' | 'related'

/** The record a reference is on. */
export type ReferenceSubject =
  | { portfolioItem: number }
  | { requirement: number }
  | { control: number }
  | { risk: number }
  | { component: number }
  | { threat: number }
  | { orgUnit: number }

export interface ExternalReferenceInput {
  relation: ReferenceRelation
  source: string
  externalId: string
  url: string
}

export interface ExternalReference extends ExternalReferenceInput {
  id: number
  /** The tool that syncs the two records fills these in. */
  externalVersion: string
  lastSyncedAt: string | null
}

export const RELATION_LABELS: Record<ReferenceRelation, string> = {
  get 'same-as'() {
    return i18n.t('references:relationLabels.sameAs')
  },
  get related() {
    return i18n.t('references:relationLabels.related')
  },
}
