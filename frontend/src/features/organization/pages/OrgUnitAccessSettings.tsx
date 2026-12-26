/** Settings, OU access: the OUs that reach items they don't own. */

import { useState } from 'react'
import { Lock, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useOrgUnits } from '@/features/organization/api/organizations'
import { GiveAccessDialog } from '@/features/organization/components/GiveAccessDialog'
import { ListState } from '@/features/organization/components/ListState'
import { SettingsPageHeader } from '@/features/organization/components/SettingsPageHeader'
import { useReviewedStep } from '@/features/organization/components/useReviewedStep'
import {
  lastChangeText,
  shortDate,
  SECOND_APPROVER_OPTIONS,
  SIGNOFF_OPTIONS,
} from '@/features/organization/lib/organization-settings'
import {
  useManagedPortfolioItems,
  useOrgUnitAccess,
  useRemoveAccess,
} from '@/features/portfolio/api/portfolio'
import type { OrgUnitAccess } from '@/features/portfolio/types/portfolio'
import { errorMessage } from '@/lib/error-message'
import { treeRows } from '@/lib/tree'

export function OrgUnitAccessSettings() {
  const items = useManagedPortfolioItems()
  const units = useOrgUnits()
  const accesses = useOrgUnitAccess()
  const removeAccess = useRemoveAccess()
  const { organization } = useWorkspace()
  const [isGiving, setIsGiving] = useState(false)
  useReviewedStep('org-unit-access')

  if (!items.data || !units.data || !accesses.data) {
    return <ListState error={items.error ?? units.error ?? accesses.error} />
  }

  const remove = (access: OrgUnitAccess) =>
    removeAccess.mutate(access.id, {
      onSuccess: () => toast.success(`Removed ${access.orgUnitName}`),
      onError: (error) => toast.error(errorMessage(error)),
    })

  return (
    <div className="space-y-4">
      <SettingsPageHeader
        title="OU access"
        description="Access to an item includes every item below it."
        actions={
          <Button onClick={() => setIsGiving(true)}>
            <Plus className="mr-1 h-4 w-4" />
            Give access
          </Button>
        }
      />

      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Portfolio item</TableHead>
              <TableHead>Owning OU</TableHead>
              <TableHead>Other OUs with access</TableHead>
              <TableHead>Given by</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {treeRows(items.data).map(({ node: item, depth }) => {
              const given = accesses.data.filter((access) => access.portfolioItem === item.id)
              return (
                <TableRow key={item.id}>
                  <TableCell className="pl-4 font-medium">
                    <span style={{ paddingLeft: `${depth * 1.25}rem` }}>
                      {depth > 0 && <span className="text-muted-foreground mr-1">└</span>}
                      {item.name}
                    </span>
                  </TableCell>
                  <TableCell>{item.owningOrgUnitName}</TableCell>
                  <TableCell className="whitespace-normal">
                    {given.length === 0 && '-'}
                    {given.map((access) => (
                      <div key={access.id} className="flex items-center gap-1 h-8">
                        {access.orgUnitName}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          aria-label={`Remove ${access.orgUnitName} from ${item.name}`}
                          title="Remove access"
                          disabled={removeAccess.isPending}
                          onClick={() => remove(access)}
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    ))}
                  </TableCell>
                  <TableCell>
                    {given.length === 0 && '-'}
                    {given.map((access) => (
                      <div key={access.id} className="flex items-center h-8">
                        {access.grantedBy?.name || access.grantedBy?.email || '-'},{' '}
                        {shortDate(access.createdAt)}
                      </div>
                    ))}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </Card>

      {organization && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <Lock className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            Threat model sign-off:{' '}
            {SIGNOFF_OPTIONS.find((option) => option.value === organization.threatModelSignoff)
              ?.label}{' '}
            · Second approver:{' '}
            {SECOND_APPROVER_OPTIONS.find((option) => option.value === organization.secondApprover)
              ?.label}{' '}
            · set in Settings › Organization
            {organization.lastChange && ` · ${lastChangeText(organization.lastChange)}`}
          </span>
        </p>
      )}

      {isGiving && (
        <GiveAccessDialog
          items={items.data}
          units={units.data}
          accesses={accesses.data}
          onClose={() => setIsGiving(false)}
        />
      )}
    </div>
  )
}
