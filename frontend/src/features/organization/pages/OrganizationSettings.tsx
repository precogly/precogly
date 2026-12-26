/** Settings, Organization. Everyone reads it; Admins change it. */

import { useWorkspace } from '@/contexts/WorkspaceContext'
import { EmailCard } from '@/features/organization/components/EmailCard'
import { ListState } from '@/features/organization/components/ListState'
import { OrganizationForm } from '@/features/organization/components/OrganizationForm'
import { SettingsPageHeader } from '@/features/organization/components/SettingsPageHeader'
import { useReviewedStep } from '@/features/organization/components/useReviewedStep'

export function OrganizationSettings() {
  const { organization, isAdmin, isLoading } = useWorkspace()
  useReviewedStep('settings', 'email')

  if (isLoading) return <ListState />

  if (!organization) {
    return (
      <p className="text-sm text-muted-foreground">
        Nobody has added you to an OU yet. Ask an Admin.
      </p>
    )
  }

  return (
    <div className="space-y-6">
      <SettingsPageHeader
        title="Organization"
        description={`${organization.name} · one organization per installation`}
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
