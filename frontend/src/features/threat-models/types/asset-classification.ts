import i18n from '@/i18n'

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
  pii: { get label() { return i18n.t('threat-models:assetClassificationConfig.pii') } },
  phi: { get label() { return i18n.t('threat-models:assetClassificationConfig.phi') } },
  financial: { get label() { return i18n.t('threat-models:assetClassificationConfig.financial') } },
  credentials: { get label() { return i18n.t('threat-models:assetClassificationConfig.credentials') } },
  intellectual_property: { get label() { return i18n.t('threat-models:assetClassificationConfig.intellectualProperty') } },
  business_critical: { get label() { return i18n.t('threat-models:assetClassificationConfig.businessCritical') } },
  public: { get label() { return i18n.t('threat-models:assetClassificationConfig.public') } },
  other: { get label() { return i18n.t('threat-models:assetClassificationConfig.other') } },
}
