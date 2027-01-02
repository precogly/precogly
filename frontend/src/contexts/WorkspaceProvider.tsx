import type { ReactNode } from 'react'
import { useMyAccess, useOrganization } from '@/features/organization/api/organizations'
import { WorkspaceContext } from './WorkspaceContext'

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { data: organization = null, isLoading: organizationLoading } = useOrganization()
  const { data: access = null, isLoading: accessLoading } = useMyAccess()

  return (
    <WorkspaceContext.Provider
      value={{
        organization,
        access,
        isAdmin: access?.isAdmin ?? false,
        managesPeople: access?.managesPeople ?? false,
        canImportPacks: access?.canImportPacks ?? false,
        usesRisks: organization?.riskAssessmentsEnabled ?? true,
        showsRisks: (access?.highestLevels.riskAssessments ?? 'invisible') !== 'invisible',
        isLoading: organizationLoading || accessLoading,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  )
}
