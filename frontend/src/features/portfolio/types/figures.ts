/** backend/apps/systems/figures.py and portfolio_views.py */

import type { ItemCriticality } from './portfolio'
import type { SignOff } from './sign-off'

export interface ThreatFigures {
  total: number
  exposed: number
  beingAddressed: number
  mitigated: number
  setAside: number
  setAsideHigh: number
}

export interface ControlFigures {
  total: number
  verified: number
  failing: number
  notChecked: number
}

export interface RequirementFigures {
  total: number
  met: number
  failing: number
  notChecked: number
  noControl: number
}

/** A null area is one the person can't read. */
export interface Figures {
  threats: ThreatFigures | null
  controls: ControlFigures | null
  requirements: RequirementFigures | null
}

export interface ItemFigures {
  /** The item alone, to add up over a scope. */
  own: Figures
  /** With everything under it. */
  total: Figures
  hasOwnWork: boolean
  childrenWithWork: number
  mainThreatModel: { id: number; name: string; signOff: SignOff } | null
}

/** One portfolio item id per thing that waits. */
export interface WaitingForMe {
  threatModels: number[]
  evidence: number[]
  changes: number[]
  riskAssessments: number[]
}

export interface PortfolioFigures {
  items: Record<string, ItemFigures>
  waitingForMe: WaitingForMe
}

export interface NeedsAttention {
  kind: 'failing' | 'review' | 'no-longer-inherited' | 'not-checked'
  item: number
  itemName: string
  message: string
  /** A path in the app. */
  link: string
}

export interface ChildItem {
  id: number
  name: string
  typeName: string | null
  criticality: ItemCriticality | ''
  figures: ItemFigures
}

export interface ItemOverview {
  figures: ItemFigures
  needsAttention: NeedsAttention[]
  children: ChildItem[]
}
