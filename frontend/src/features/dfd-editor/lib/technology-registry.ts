import i18n from '@/i18n'
import type { DiagramNodeType } from '../types'

export interface Technology {
  id: string
  name: string
  category: TechnologyCategory
  description?: string
  icon?: string
  vendor?: 'aws' | 'azure' | 'gcp' | 'generic'
}

export type TechnologyCategory =
  | 'database'
  | 'backend'
  | 'frontend'
  | 'infrastructure'
  | 'messaging'
  | 'cache'
  | 'storage'
  | 'auth'
  | 'monitoring'
  | 'compute'
  | 'networking'
  | 'security'
  | 'other'

// Map diagram node types to relevant technology categories.
// When adding a new TechnologyCategory, add it here too or it won't appear in the combobox.
export const NODE_TYPE_CATEGORIES: Record<DiagramNodeType, TechnologyCategory[]> = {
  datastore: ['database', 'storage', 'cache'],
  process: ['compute', 'backend', 'messaging', 'security', 'networking', 'auth', 'monitoring', 'storage', 'other'],
  humanActor: [], // Human actors typically don't have technologies
  systemActor: [], // System actors (external systems) typically don't have internal technologies
  trustZone: ['networking'], // Will be further filtered by TRUST_ZONE_TECHNOLOGY_IDS
  systemScope: ['infrastructure', 'networking'],
  stickyNote: [],
  table: [], // Annotation, not a component — nothing to assign a technology to
}

// Technology IDs that are appropriate for Trust Zones
// These define network zones/segments, NOT components that sit at boundaries
export const TRUST_ZONE_TECHNOLOGY_IDS: string[] = [
  // AWS VPCs and Subnets
  'aws-vpc',
  'aws-subnet-public',
  'aws-subnet-private',
  'aws-privatelink',
  'aws-transit-gateway',

  // Azure VNets and Subnets
  'azure-vnet',
  'azure-subnet',
  'azure-private-endpoint',
  'azure-virtual-wan',

  // GCP VPCs and Subnets
  'gcp-vpc',
  'gcp-subnet',
  'gcp-private-service-connect',
  'gcp-network-connectivity',

  // Generic Network Boundaries
  'vlan',
  'network-segment',
  'dmz-network',

  // Container/Kubernetes Boundaries
  'k8s-namespace',
  'k8s-network-policy',
  'docker-network',
  'service-mesh',
]

export const TECHNOLOGY_CATEGORIES: Record<TechnologyCategory, { label: string; color: string }> = {
  database: { get label() { return i18n.t('dfd-editor:technologyCategories.database') }, color: '#9333ea' },
  backend: { get label() { return i18n.t('dfd-editor:technologyCategories.backend') }, color: '#2563eb' },
  frontend: { get label() { return i18n.t('dfd-editor:technologyCategories.frontend') }, color: '#16a34a' },
  infrastructure: { get label() { return i18n.t('dfd-editor:technologyCategories.infrastructure') }, color: '#ea580c' },
  messaging: { get label() { return i18n.t('dfd-editor:technologyCategories.messaging') }, color: '#0891b2' },
  cache: { get label() { return i18n.t('dfd-editor:technologyCategories.cache') }, color: '#dc2626' },
  storage: { get label() { return i18n.t('dfd-editor:technologyCategories.storage') }, color: '#7c3aed' },
  auth: { get label() { return i18n.t('dfd-editor:technologyCategories.auth') }, color: '#ca8a04' },
  monitoring: { get label() { return i18n.t('dfd-editor:technologyCategories.monitoring') }, color: '#64748b' },
  compute: { get label() { return i18n.t('dfd-editor:technologyCategories.compute') }, color: '#0d9488' },
  networking: { get label() { return i18n.t('dfd-editor:technologyCategories.networking') }, color: '#c026d3' },
  security: { get label() { return i18n.t('dfd-editor:technologyCategories.security') }, color: '#3b82f6' },
  other: { get label() { return i18n.t('dfd-editor:technologyCategories.other') }, color: '#475569' },
}
