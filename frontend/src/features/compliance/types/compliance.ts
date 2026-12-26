/** Frameworks as the library lists them. backend/apps/compliance/serializers.py */

export type FrameworkKind =
  | 'regulation'
  | 'certification'
  | 'guidance'
  | 'verification'
  | 'awareness'
  | 'unspecified'

/** In the order frameworks are grouped. */
export const FRAMEWORK_KIND_LABELS: Record<FrameworkKind, string> = {
  regulation: 'Regulation',
  certification: 'Certification',
  guidance: 'Guidance',
  verification: 'Verification',
  awareness: 'Awareness',
  unspecified: 'Other',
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
