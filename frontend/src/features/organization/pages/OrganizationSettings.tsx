/** Settings, Organization. Everyone reads it; Admins change it. */

import { useTranslation } from 'react-i18next'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { EmailCard } from '@/features/organization/components/EmailCard'
import { ListState } from '@/features/organization/components/ListState'
import { OrganizationForm } from '@/features/organization/components/OrganizationForm'
import { SettingsPageHeader } from '@/features/organization/components/SettingsPageHeader'

export function OrganizationSettings() {
  const { t } = useTranslation('organization')
  const { organization, isAdmin, isLoading } = useWorkspace()

  if (isLoading) return <ListState />

  if (!organization) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('organizationSettings.nobodyHasAddedYouToAn')}
      </p>
    )
  }

  return (
    <div className="space-y-6">
      <SettingsPageHeader
        title={t('organizationSettings.organization')}
        description={t('organizationSettings.oneOrganizationPerInstallation', { name: organization.name })}
      />
      <OrganizationForm
        // Remounts with the saved values when they change.
        key={organization.updatedAt}
        organization={organization}
        canEdit={isAdmin}
      />
      {isAdmin && <EmailCard />}
    </div>
  )
}
