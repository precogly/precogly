/** GET /threat-models/<id>/report/ and .../versions/<n>/report/. backend/apps/threat_models/report.py */

import type { ThreatStatus } from '@/features/risks/types/risk'
import type { ThreatModelVersion } from '@/features/portfolio/types/sign-off'
import type { Verification } from '@/types/verification'

export type ModelReportType = 'executive' | 'technical' | 'full' | 'pentest'

export interface ReportComponent {
  refId: string
  name: string
  description: string
  kind: string
  category: string
  componentType: string
  vendor: string
  zone: string
  stores: string[]
}

export interface ReportZone {
  refId: string
  name: string
  description: string
  type: string
  trustLevel: number | string | null
}

export interface ReportBoundary {
  refId: string
  name: string
  description: string
  type: string
  zones: string[]
  authentication: string[]
  authorization: string[]
  dataValidation: boolean
  logging: boolean
  monitoring: boolean
  rateLimit: string
}

export interface ReportFlow {
  refId: string
  name: string
  type: string
  source: string
  destination: string
  bidirectional: boolean
  protocols: string[]
  port: number | string | null
  encrypted: boolean | null
  authentication: string[]
  authorization: string[]
  hasSensitiveData: boolean
  data: string[]
}

export interface ReportDataAsset {
  refId: string
  name: string
  description: string
  classification: string
  regulations: string[]
  confidentiality: string
  integrity: string
  availability: string
  storedIn: Array<{ component: string; encrypted: boolean | null }>
}

export interface ReportDiagram {
  refId: string
  name: string
  type: string
  isPrimary: boolean
  canvasData: {
    nodes?: Array<{ id: string; data?: { refId?: string; label?: string; name?: string } }>
    edges?: Array<{ id: string; data?: { refId?: string; label?: string } }>
    notationStyle?: string
  } | null
}

export interface ReportAssumption {
  description: string
  validity: string
  topic: string
  impact: string
  owner: string
  components: string[]
}

export interface ReportBlueprint {
  refId: string
  name: string
  description: string
  modelTypes: string[]
  scope: string
  outOfScope: Array<{ name: string; reason: string }>
  diagrams: ReportDiagram[]
  zones: ReportZone[]
  boundaries: ReportBoundary[]
  components: ReportComponent[]
  flows: ReportFlow[]
  dataAssets: ReportDataAsset[]
  assumptions: ReportAssumption[]
  relatedModels: Array<{ name: string; relationType: string }>
}

export interface ReportThreat {
  refId: string
  number: number | null
  displayNumber: string
  name: string
  description: string
  wholeSystem: boolean
  targets: string[]
  severity: string
  likelihood: string
  impact: string
  impactDescription: string
  dataAtStake: string[]
  actor: string
  intent: string
  accessLevel: string
  triageStatus: string
  decisionRationale: string
  /** Null for a threat that is set aside. */
  status: ThreatStatus | null
  taxonomies: Array<{ taxonomy: string; id: string; title?: string }>
  businessObjectives: string[]
  vulnerabilities: Array<{ id: string; description: string; url: string }>
  /** refIds of its controls. */
  controls: string[]
}

export interface ReportControl {
  refId: string
  name: string
  description: string
  category: string
  status: string
  owner: string
  implementedBy: string[]
  appliesTo: string[]
  threats: string[]
  externalReferences: Array<{ relation: string; label: string; url: string }>
  /** How it stands on the day the report is made. Null when deleted since. */
  now: {
    id: number
    displayNumber: string
    itemName: string
    status: string
    verification: Verification
    evidenceFrom: string | null
    counts: boolean
  } | null
}

interface ReportCase {
  name: string
  description: string
  steps: string[]
}

export interface ModelReport {
  generatedAt: string
  version: ThreatModelVersion | null
  name: string
  description: string
  portfolioItem: { id: number; name: string }
  methodologies: string[]
  blueprints: ReportBlueprint[]
  threats: ReportThreat[]
  controls: ReportControl[]
  requirements: Array<{
    name: string
    description: string
    priority: string
    acceptanceCriteria: string[]
  }>
  businessObjectives: Array<{
    name: string
    description: string
    criticality: string
    owner: string
  }>
  useCases: ReportCase[]
  abuseCases: Array<ReportCase & { targets: string[] }>
  /** As they are on the day the report is made, also for a version. */
  referenceImages: Array<{ filename: string; description: string }>
}
