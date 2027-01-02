/** Frameworks as the library lists them. backend/apps/compliance/serializers.py */

import i18n from '@/i18n'

export type FrameworkKind =
  | 'regulation'
  | 'certification'
  | 'guidance'
  | 'verification'
  | 'awareness'
  | 'unspecified'

/** In the order frameworks are grouped. */
export const FRAMEWORK_KIND_LABELS: Record<FrameworkKind, string> = {
  get regulation() {
    return i18n.t('compliance:frameworkKindLabels.regulation')
  },
  get certification() {
    return i18n.t('compliance:frameworkKindLabels.certification')
  },
  get guidance() {
    return i18n.t('compliance:frameworkKindLabels.guidance')
  },
  get verification() {
    return i18n.t('compliance:frameworkKindLabels.verification')
  },
  get awareness() {
    return i18n.t('compliance:frameworkKindLabels.awareness')
  },
  get unspecified() {
    return i18n.t('compliance:frameworkKindLabels.unspecified')
  },
}

export interface Framework {
  id: number
  slug: string
  name: string
  version: string
  kind: FrameworkKind
  issuer: string
  description: string
  sourcePack: number
  packSlug: string
  packVersion: string
  requirementCount: number
}

export interface FrameworkRequirement {
  id: number
  framework: number
  frameworkName: string
  sectionCode: string
  name: string
  description: string
}

export interface CountermeasureStandardMapping {
  id: number
  countermeasureLibrary: number
  countermeasureName: string
  requirement: number
  requirementCode: string
  frameworkName: string
}
