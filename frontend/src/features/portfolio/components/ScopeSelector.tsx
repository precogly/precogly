import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { errorMessage } from '@/lib/error-message'
import { treeRows } from '@/lib/tree'
import { useSaveScope } from '@/features/organization/api/organizations'
import type { OrgUnit, Scope } from '@/features/organization/types/organization'

const EVERYTHING = 'everything'

export function ScopeSelector({
  orgUnits,
  scope,
  onChange,
}: {
  orgUnits: OrgUnit[]
  scope: Scope
  onChange?: () => void
}) {
  const { t } = useTranslation('portfolio')
  const saveScope = useSaveScope()

  const save = (change: Partial<Scope>) => {
    onChange?.()
    saveScope.mutate(
      { ...scope, ...change },
      { onError: (error) => toast.error(errorMessage(error)) }
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Label htmlFor="scope-org-unit">{t('scopeSelector.scope')}</Label>
      <Select
        value={scope.orgUnit === null ? EVERYTHING : String(scope.orgUnit)}
        onValueChange={(value) => save({ orgUnit: value === EVERYTHING ? null : Number(value) })}
      >
        <SelectTrigger id="scope-org-unit" className="w-64">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={EVERYTHING}>{t('scopeSelector.everythingICanSee')}</SelectItem>
          {treeRows(orgUnits).map(({ node: unit, depth }) => (
            <SelectItem key={unit.id} value={String(unit.id)}>
              <span style={{ paddingLeft: depth * 12 }}>{unit.name}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {scope.orgUnit !== null && (
        <div className="flex items-center gap-2">
          <Checkbox
            id="scope-includes-children"
            checked={scope.includesChildren}
            onCheckedChange={(checked) => save({ includesChildren: checked === true })}
          />
          <Label htmlFor="scope-includes-children" className="font-normal">
            {t('scopeSelector.includeSubOUs')}
          </Label>
        </div>
      )}
    </div>
  )
}
