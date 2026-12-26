import { lazy } from 'react'

export { PortfolioPage } from '@/features/portfolio/pages/PortfolioPage'
export { PortfolioItemPage } from '@/features/portfolio/pages/PortfolioItemPage'
export { ThreatModelDetail } from '@/features/threat-models/pages/ThreatModelDetail'
export { default as DFDEditor } from '@/features/dfd-editor'
export { Libraries } from '@/features/libraries'
export { GuestLayout, GuestDFDEditorPage } from '@/features/guest-editor'
export { Login } from './Login'
export { Signup } from './Signup'
export { ForgotPassword } from './ForgotPassword'
export { ResetPassword } from './ResetPassword'
export { Setup } from './Setup'
export {
  AcceptInvitation,
  SettingsLayout,
  ProfileSettings,
  OrganizationSettings,
  OrgUnitTreeSettings,
  PortfolioTreeSettings,
  PeopleSettings,
  OrgUnitAccessSettings,
  ChangeHistorySettings,
} from '@/features/organization'
export { AIProviderSettings } from '@/features/ai'
export { OAuthConsent, OAuthError, AuthorizedApplicationsSettings } from '@/features/oauth'

export const GuestThreatAnalysis = lazy(() =>
  import('@/features/guest-editor/components/GuestThreatAnalysis').then((m) => ({
    default: m.GuestThreatAnalysis,
  }))
)
export { ControlLinkPage } from '@/features/verifications/pages/ControlLinkPage'
export { RequirementLinkPage } from '@/features/verifications/pages/RequirementLinkPage'
export { PlanLinkPage } from '@/features/verifications/pages/PlanLinkPage'
export { RiskRegisterPage } from '@/features/risks/pages/RiskRegisterPage'
export { RiskLinkPage } from '@/features/risks/pages/RiskLinkPage'
