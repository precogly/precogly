/** The organization, its OUs and its people. backend/apps/organizations/serializers.py */

export type AccessLevel = 'invisible' | 'read' | 'write' | 'approve'
export type AccessArea = 'threat_models' | 'risk_assessments' | 'verifications'
export type AccessPreset = 'engineer' | 'security' | 'grc' | 'auditor' | 'custom'

/** A person's level on each area, as memberships and invitations store it. */
export interface AccessLevels {
  threatModelsLevel: AccessLevel
  riskAssessmentsLevel: AccessLevel
  verificationsLevel: AccessLevel
}

/** The same levels, as `my-access` and portfolio items report them. */
export interface LevelsByArea {
  threatModels: AccessLevel
  riskAssessments: AccessLevel
  verifications: AccessLevel
}

export interface Person {
  id: number
  name: string
  email: string
}

export interface MyAccess {
  isAdmin: boolean
  reachableItemCount: number
  highestLevels: LevelsByArea
  memberships: Array<AccessLevels & { orgUnit: number; orgUnitName: string; preset: AccessPreset }>
}

export type ThreatModelSignoff = 'team-attests' | 'security-approves'
export type SecondApprover = 'off' | 'admin-override' | 'strict'

export interface Organization {
  id: number
  name: string
  threatModelSignoff: ThreatModelSignoff
  secondApprover: SecondApprover
  riskAssessmentsEnabled: boolean
  lastChange: { changedBy: string; createdAt: string } | null
  createdAt: string
  updatedAt: string
}

export type UpdateOrganizationInput = Partial<
  Pick<Organization, 'name' | 'threatModelSignoff' | 'secondApprover' | 'riskAssessmentsEnabled'>
>

/** One row of an "Edit types" list, in order from the top. No id means new. */
export interface NodeType {
  id?: number | null
  name: string
  canNest: boolean
  position?: number
}

export interface OrgUnit {
  id: number
  name: string
  code: string
  type: number | null
  typeName: string | null
  parent: number | null
  memberCount: number
  /** What the OU owns or was given. Only Admins get this list. */
  items: Array<{ id: number; name: string }>
}

export interface OrgUnitInput {
  name: string
  code?: string
  type?: number | null
  parent: number | null
}

export interface Membership extends AccessLevels {
  id: number
  person: Person
  orgUnit: number
  orgUnitName: string
  preset: AccessPreset
  source: 'install' | 'invitation' | 'manual'
  createdAt: string
}

export interface Invitation extends AccessLevels {
  id: number
  email: string
  orgUnit: number
  orgUnitName: string
  preset: AccessPreset
  expiresAt: string
  /** To copy when there is no email. */
  link: string
}

export interface AddMemberInput extends AccessLevels {
  email: string
  orgUnit: number
}

/** Someone with an account becomes a member at once; anyone else is invited. */
export interface AddMemberResponse {
  membership?: Membership
  invitation?: Invitation
  emailSent?: boolean
  emailProblem?: string
}

export interface Account extends Person {
  isActive: boolean
  isAdmin: boolean
  hasSignedIn: boolean
  memberships: Membership[]
}

export interface EmailSettings {
  host: string
  port: number
  security: 'starttls' | 'tls' | 'none'
  username: string
  hasPassword: boolean
  fromAddress: string
}

export interface EmailSettingsInput extends Omit<EmailSettings, 'hasPassword'> {
  /** Left out keeps the saved one. */
  password?: string
}

export type SetupStep =
  | 'library-packs'
  | 'org-units'
  | 'portfolio'
  | 'org-unit-access'
  | 'email'
  | 'people'
  | 'settings'

export interface SetupChecklist {
  steps: Array<{ id: SetupStep; done: boolean }>
  hidden: boolean
  hasSecondAdmin: boolean
}

export interface InvitationDetails {
  email: string
  orgUnitName: string
  organizationName: string
  hasAccount: boolean
}

/** The OU whose items the lists show. Null means everything in reach. */
export interface Scope {
  orgUnit: number | null
  includesChildren: boolean
}

export interface AccessChange {
  id: number
  kind: string
  changedBy: Person | null
  person: Person | null
  orgUnit: number | null
  orgUnitName: string | null
  portfolioItem: number | null
  portfolioItemName: string | null
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  createdAt: string
}
