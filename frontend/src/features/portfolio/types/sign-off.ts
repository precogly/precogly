/** Names for how a threat model version was reviewed and signed. */

import i18n from '@/i18n'
import type { ReviewKind, SignMethod } from '@/features/threat-models/types/core'

export type {
  ReviewKind,
  SignOff,
  ThreatModelVersion,
  VersionLine,
} from '@/features/threat-models/types/core'

export const REVIEW_KIND_LABELS: Record<ReviewKind, string> = {
  get 'no-concerns'() {
    return i18n.t('portfolio:reviewKindLabels.noConcerns')
  },
  get 'changes-suggested'() {
    return i18n.t('portfolio:reviewKindLabels.changesSuggested')
  },
  get 'changes-requested'() {
    return i18n.t('portfolio:reviewKindLabels.changesRequested')
  },
  get comment() {
    return i18n.t('portfolio:reviewKindLabels.comment')
  },
}

export const SIGN_METHOD_LABELS: Record<SignMethod | '', string> = {
  '': '',
  get attested() {
    return i18n.t('portfolio:signMethodLabels.attested')
  },
  get 'second-person'() {
    return i18n.t('portfolio:signMethodLabels.secondPerson')
  },
  get self() {
    return i18n.t('portfolio:signMethodLabels.self')
  },
  get 'admin-override'() {
    return i18n.t('portfolio:signMethodLabels.adminOverride')
  },
}
