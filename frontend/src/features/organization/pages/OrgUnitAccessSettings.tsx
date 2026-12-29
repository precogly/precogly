/** Settings, Item access: who reaches which item, apart from the OU that owns it. */

import { useState } from 'react'
import { Lock, X } from 'lucide-react'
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
import { ListState } from '@/features/organization/components/ListState'
import { SettingsPageHeader } from '@/features/organization/components/SettingsPageHeader'
import {
  lastChangeText,
  SECOND_APPROVER_OPTIONS,
  SIGNOFF_OPTIONS,
} from '@/features/organization/lib/organization-settings'
import {
  useManagedPortfolioItems,
  useOrgUnitAccess,
  usePersonAccess,
  useRemoveAccess,
  useRemovePersonAccess,
} from '@/features/portfolio/api/portfolio'
import { ShareDialog } from '@/features/portfolio/components/ShareDialog'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { PRESET_LABELS } from '@/features/organization/lib/presets'
import { errorMessage } from '@/lib/error-message'
import { treeRows } from '@/lib/tree'
import { formatDate } from '@/lib/format'

export function OrgUnitAccessSettings() {
  const items = useManagedPortfolioItems()
  const accesses = useOrgUnitAccess()
  const people = usePersonAccess()
  const removeAccess = useRemoveAccess()
  const removePerson = useRemovePersonAccess()
  const { organization } = useWorkspace()
  const [sharing, setSharing] = useState<PortfolioItem | null>(null)

  const removed = (name: string) => ({
    onSuccess: () => toast.success(`Removed ${name}`),
    onError: (error: unknown) => toast.error(errorMessage(error)),
  })

  if (!items.data || !accesses.data || !people.data) {
    return <ListState error={items.error ?? accesses.error ?? people.error} />
  }

  /** The OUs and the people an item was shared with, in one list. */
  const sharedWith = (item: PortfolioItem) => [
    ...accesses.data
      .filter((access) => access.portfolioItem === item.id)
      .map((access) => ({
        key: `org-unit-${access.id}`,
        name: access.orgUnitName,
        detail: 'OU',
        grantedBy: access.grantedBy,
        createdAt: access.createdAt,
        remove: () => removeAccess.mutate(access.id, removed(access.orgUnitName)),
      })),
    ...people.data
      .filter((access) => access.portfolioItem === item.id)
      .map((access) => ({
        key: `person-${access.id}`,
        name: access.person.name || access.person.email,
        detail: PRESET_LABELS[access.preset],
        grantedBy: access.grantedBy,
        createdAt: access.createdAt,
        remove: () =>
          removePerson.mutate(access.id, removed(access.person.name || access.person.email)),
      })),
  ]

  return (
    <div className="space-y-4">
      <SettingsPageHeader
        title="Item access"
        description="The OU that owns an item always has access. Access to an item includes every item below it."
      />

      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Portfolio item</TableHead>
              <TableHead>Owning OU</TableHead>
              <TableHead>Shared with</TableHead>
              <TableHead>Given by</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {treeRows(items.data).map(({ node: item, depth }) => {
              const given = sharedWith(item)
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
                      <div key={access.key} className="flex items-center gap-1 h-8">
                        {access.name}
                        <span className="text-muted-foreground">· {access.detail}</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          aria-label={`Remove ${access.name} from ${item.name}`}
                          title="Remove access"
                          disabled={removeAccess.isPending || removePerson.isPending}
                          onClick={access.remove}
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    ))}
                  </TableCell>
                  <TableCell>
                    {given.length === 0 && '-'}
                    {given.map((access) => (
                      <div key={access.key} className="flex items-center h-8">
                        {access.grantedBy?.name || access.grantedBy?.email || '-'},{' '}
                        {formatDate(access.createdAt)}
                      </div>
                    ))}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`Share ${item.name}`}
                      onClick={() => setSharing(item)}
                    >
                      Share
                    </Button>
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

      {sharing && <ShareDialog item={sharing} onClose={() => setSharing(null)} />}
    </div>
  )
}
