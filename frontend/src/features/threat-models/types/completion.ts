/**
 * System definition item for completion status
 */
export interface SystemDefinitionItem {
  id: string
  label: string
  checked: boolean
  count: number
  countLabel: string
}

/**
 * Coverage item for completion status
 */
export interface CoverageItem {
  id: string
  label: string
  numerator: number
  denominator: number
  percentage: number
}

/**
 * A flagged item in a quality signal
 */
export interface QualitySignalFlaggedItem {
  id: number
  name: string
  detail?: string
  componentName?: string
  flowLabel?: string
}

/**
 * Quality signal result
 */
export interface QualitySignal {
  id: string
  status: 'ok' | 'warning'
  okLabel: string
  warningLabel: string
  flaggedItems: QualitySignalFlaggedItem[]
}

/**
 * Enhanced completion status structure
 */
export interface CompletionStatus {
  systemDefinition: SystemDefinitionItem[]
  coverage: CoverageItem[]
  qualitySignals: QualitySignal[]
  /** For the sign-off view: unknown counts as unverified (plan step 9). */
  assumptions?: { total: number; unverified: number }
}
