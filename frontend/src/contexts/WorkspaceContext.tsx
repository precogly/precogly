/** The organization and what the signed-in person may do in it. */

import { createContext, useContext } from 'react'
import type { MyAccess, Organization } from '@/features/organization/types/organization'

export interface WorkspaceContextType {
  /** Null for an account nobody has added to an OU yet. */
  organization: Organization | null
  access: MyAccess | null
  /** The Admin setting: settings, trees and people, and removing library packs. */
  isAdmin: boolean
  /** People and access is there for them: an Admin, or an admin of an OU. */
  managesPeople: boolean
  /** Imports packs from the catalog: an Admin, or an admin of an OU. */
  canImportPacks: boolean
  /** The organization uses Risk Assessments. */
  usesRisks: boolean
  /** The Risk Register and the Risk Assessments tab exist for this person. */
  showsRisks: boolean
  isLoading: boolean
}

export const WorkspaceContext = createContext<WorkspaceContextType | undefined>(undefined)

export function useWorkspace() {
  const context = useContext(WorkspaceContext)
  if (context === undefined) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider')
  }
  return context
}
