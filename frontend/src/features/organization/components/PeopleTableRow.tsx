import { useTranslation } from 'react-i18next'
import { Pencil, Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { TableCell, TableRow } from '@/components/ui/table'
import type { PeopleRow } from '@/features/organization/lib/people-rows'
import { LEVEL_LABELS, PRESET_LABELS } from '@/features/organization/lib/presets'
import { useShownAreas } from './useShownAreas'
import type { Invitation } from '@/features/organization/types/organization'

export function PeopleTableRow({
  row,
  onEdit,
  onAddToUnit,
  onCopyLink,
  onRenew,
  onCancel,
}: {
  row: PeopleRow
  onEdit: () => void
  onAddToUnit: (email: string) => void
  onCopyLink: (invitation: Invitation) => void
  onRenew: (invitation: Invitation) => void
  onCancel: (invitation: Invitation) => void
}) {
  const { t } = useTranslation(['organization', 'common'])
  const areas = useShownAreas()
  const account = row.kind === 'invitation' ? undefined : row.account
  const grant =
    row.kind === 'member' ? row.membership : row.kind === 'invitation' ? row.invitation : undefined
  const email = row.kind === 'invitation' ? row.invitation.email : row.account.email
  const name = account?.name || email

  return (
    <TableRow>
      <TableCell className="pl-4">
        <div className="flex items-center gap-2 font-medium">
          {name}
          {account?.isAdmin && <Badge variant="secondary">{t('peopleTableRow.admin')}</Badge>}
        </div>
        {name !== email && <div className="text-xs text-muted-foreground">{email}</div>}
      </TableCell>
      {grant ? (
        <>
          <TableCell>
            <div className="flex items-center gap-2">
              {grant.orgUnitName ?? (row.kind === 'invitation' && row.invitation.portfolioItemName)}
              {grant.isOrgUnitAdmin && <Badge variant="outline">{t('peopleTableRow.ouAdmin')}</Badge>}
              {!grant.orgUnitName && <Badge variant="outline">{t('peopleTableRow.sharedItem')}</Badge>}
            </div>
          </TableCell>
          {areas.map(({ field }) => (
            <TableCell key={field}>{LEVEL_LABELS[grant[field]]}</TableCell>
          ))}
          <TableCell>{PRESET_LABELS[grant.preset]}</TableCell>
        </>
      ) : (
        <TableCell colSpan={areas.length + 2} className="text-muted-foreground">
          {t('peopleTableRow.notInAnyOuYet')}
        </TableCell>
      )}
      <TableCell>
        {row.kind === 'invitation' ? (
          <div className="flex items-center gap-2">
            {t('peopleTableRow.invited')}
            {row.invitation.link && (
              <Button
                variant="link"
                size="sm"
                className="px-0"
                onClick={() => onCopyLink(row.invitation)}
              >
                {t('peopleTableRow.copyLink')}
              </Button>
            )}
          </div>
        ) : row.account.isActive ? (
          t('peopleTableRow.active')
        ) : (
          t('peopleTableRow.deactivated')
        )}
      </TableCell>
      <TableCell>
        <div className="flex items-center justify-end gap-1">
          {row.kind === 'invitation' && (
            <>
              {row.invitation.link && (
                <Button variant="ghost" size="sm" onClick={() => onRenew(row.invitation)}>
                  {t('peopleTableRow.renew')}
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => onCancel(row.invitation)}>
                {t('common:cancel')}
              </Button>
            </>
          )}
          {row.kind === 'unplaced' && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('peopleTableRow.addToAnOu', { name })}
              title={t('peopleTableRow.addToOrgUnitButton')}
              onClick={() => onAddToUnit(email)}
            >
              <Plus className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('peopleTableRow.edit', { name })}
            title={t('common:edit')}
            onClick={onEdit}
          >
            <Pencil className="h-4 w-4" />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  )
}
