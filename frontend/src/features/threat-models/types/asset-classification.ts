/**
 * Asset classification types
 */
export type AssetClassification =
  | 'pii'
  | 'phi'
  | 'financial'
  | 'credentials'
  | 'intellectual_property'
  | 'business_critical'
  | 'public'
  | 'other'

export const ASSET_CLASSIFICATION_CONFIG: Record<AssetClassification, { label: string }> = {
  pii: { label: 'PII (Personal Identifiable Information)' },
  phi: { label: 'PHI (Protected Health Information)' },
  financial: { label: 'Financial Data' },
  credentials: { label: 'Credentials / Secrets' },
  intellectual_property: { label: 'Intellectual Property' },
  business_critical: { label: 'Business Critical' },
  public: { label: 'Public Data' },
  other: { label: 'Other' },
}
