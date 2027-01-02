/** The portfolio tree. backend/apps/systems/portfolio_serializers.py */

import i18n from '@/i18n'
import type {
  AccessLevels,
  AccessPreset,
  Invitation,
  LevelsByArea,
  Person,
} from '@/features/organization/types/organization'

export type ItemCriticality = 'critical' | 'high' | 'moderate' | 'low'
export type ItemLifecycleState = 'development' | 'production' | 'decommissioned'

/** The server refuses anything but http and https. */
export interface WebLink {
  label?: string
  url: string
}

export interface Certification {
  standard: string
  expiry?: string | null
  [key: string]: unknown
}

export interface PortfolioItem {
  id: number
  name: string
  type: number | null
  /** Null on the root item, which is the organization itself. */
  typeName: string | null
  parent: number | null
  /** The items above, from the root down. Some may be out of the person's reach. */
  path: Array<{ id: number; name: string; canOpen: boolean }>
  owningOrgUnit: number
  owningOrgUnitName: string
  owner: number | null
  /** An owner without an account. */
  ownerName: string
  ownerPerson: Person | null
  description: string
  criticality: ItemCriticality | ''
  lifecycleState: ItemLifecycleState | ''
  version: string
  /** Dates as YYYY-MM-DD. */
  placedOnMarketOn: string | null
  supportEndsOn: string | null
  dataHandled: string[]
  dataClassification: string
  certifications: Certification[]
  links: WebLink[]
  myLevels: LevelsByArea
  /** The most the person may give on this item. Null: they can't share it. */
  mayShare: AccessLevels | null
  /** Whether the person chooses its packs, requirement sets and taxonomies. */
  maySetPacks: boolean
  threatModelCount: number
  createdAt: string
  updatedAt: string
}

export type PortfolioItemInput = Partial<
  Pick<
    PortfolioItem,
    | 'name'
    | 'type'
    | 'parent'
    | 'owningOrgUnit'
    | 'owner'
    | 'ownerName'
    | 'description'
    | 'criticality'
    | 'lifecycleState'
    | 'version'
    | 'placedOnMarketOn'
    | 'supportEndsOn'
    | 'dataHandled'
    | 'dataClassification'
    | 'certifications'
    | 'links'
  >
>

/** An OU that reaches an item it does not own. */
export interface OrgUnitAccess {
  id: number
  portfolioItem: number
  orgUnit: number
  orgUnitName: string
  grantedBy: Person | null
  createdAt: string
}

/** An item shared with one person, whatever OU they are in. */
export interface PersonAccess extends AccessLevels {
  id: number
  portfolioItem: number
  person: Person
  preset: AccessPreset
  grantedBy: Person | null
  createdAt: string
}

export interface ShareItemInput extends AccessLevels {
  email: string
  portfolioItem: number
}

/** What the Share dialog shows. ``via`` names the item above that the access comes from. */
export interface ItemSharing {
  mayGive: AccessLevels
  orgUnits: Array<{ id: number | null; orgUnitName: string; owns: boolean; via: string | null }>
  people: Array<PersonAccess & { via: string | null }>
  invitations: Invitation[]
  orgUnitsToAdd: Array<{ id: number; name: string; parentName: string | null }>
}

export const CRITICALITY_LABELS: Record<ItemCriticality, string> = {
  get critical() {
    return i18n.t('portfolio:criticalityLabels.critical')
  },
  get high() {
    return i18n.t('portfolio:criticalityLabels.high')
  },
  get moderate() {
    return i18n.t('portfolio:criticalityLabels.moderate')
  },
  get low() {
    return i18n.t('portfolio:criticalityLabels.low')
  },
}

export const LIFECYCLE_LABELS: Record<ItemLifecycleState, string> = {
  get development() {
    return i18n.t('portfolio:lifecycleLabels.development')
  },
  get production() {
    return i18n.t('portfolio:lifecycleLabels.production')
  },
  get decommissioned() {
    return i18n.t('portfolio:lifecycleLabels.decommissioned')
  },
}

/** What each tab of an item gets. The view and row come from the URL:
 *  /portfolio/12/verifications/controls/9 */
export interface ItemTabProps {
  item: PortfolioItem
  view?: string
  rowId?: string
}
