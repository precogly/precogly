import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useFrameworks } from '@/features/compliance/api/compliance'
import { FRAMEWORK_KIND_LABELS, type Framework } from '@/features/compliance/types/compliance'
import {
  useItemFrameworks,
  useSetItemFramework,
} from '@/features/libraries/api/item-packs'
import { compareVersions } from '@/features/libraries/lib/versions'
import type { ItemFramework, RequirementToDecide } from '@/features/libraries/types/packs'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { ItemPacksFrameworkForm } from './ItemPacksFrameworkForm'
import { ItemPacksRemove } from './ItemPacksRemove'
import { ItemPacksSwitch } from './ItemPacksSwitch'
import { ListState } from './ListState'

export function ItemPacksFrameworks({ item }: { item: PortfolioItem }) {
  const { t } = useTranslation('organization')
  const rows = useItemFrameworks(item.id)
  const frameworks = useFrameworks()
  const setFramework = useSetItemFramework()
  /** 'new' for "Add requirement set", a row to change which requirements it has. */
  const [editing, setEditing] = useState<ItemFramework | 'new' | null>(null)
  const [switching, setSwitching] = useState<{
    row: ItemFramework
    from: Framework
    to: Framework
  } | null>(null)
  const [removing, setRemoving] = useState<ItemFramework | null>(null)
  const [toDecide, setToDecide] = useState<RequirementToDecide[]>([])

  if (!rows.data || !frameworks.data) {
    return <ListState error={rows.error ?? frameworks.error} />
  }

  const versionsOf = (frameworkId: number) => {
    const slug = frameworks.data.find((framework) => framework.id === frameworkId)?.slug
    return frameworks.data
      .filter((framework) => framework.slug === slug)
      .sort((first, second) => compareVersions(second.packVersion, first.packVersion))
  }
  const taken = new Set(
    rows.data.flatMap((row) => versionsOf(row.framework).map((framework) => framework.slug))
  )

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{t('itemPacksFrameworks.requirements')}</h3>
      {rows.data.length === 0 && <p className="text-sm text-muted-foreground">{t('itemPacksFrameworks.none')}</p>}
      <ul className="space-y-1">
        {rows.data.map((row) => {
          const isOwn = row.portfolioItem === item.id
          const versions = versionsOf(row.framework)
          return (
            <li key={row.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">
                {row.name} {row.version}
              </span>
              <Badge variant="outline">{FRAMEWORK_KIND_LABELS[row.kind]}</Badge>
              <span className="text-muted-foreground">
                {row.includesAll
                  ? t('itemPacksFrameworks.requirementCount', { count: row.requirementCount })
                  : t('itemPacksFrameworks.chosenCount', { count: row.requirementCount })}
              </span>
              {isOwn && versions.length > 1 ? (
                <Select
                  value={String(row.framework)}
                  onValueChange={(value) => {
                    const from = versions.find((framework) => framework.id === row.framework)
                    const to = versions.find((framework) => framework.id === Number(value))
                    if (from && to) setSwitching({ row, from, to })
                  }}
                >
                  <SelectTrigger size="sm" aria-label={t('itemPacksFrameworks.versionOf', { name: row.name })}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {versions.map((framework) => (
                      <SelectItem key={framework.id} value={String(framework.id)}>
                        {framework.packVersion}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <span className="text-muted-foreground">{row.packVersion}</span>
              )}
              {!isOwn && (
                <span className="text-muted-foreground">
                  {t('itemPacksFrameworks.inheritedFrom', { portfolioItemName: row.portfolioItemName })}
                </span>
              )}
              {row.newerVersion && (
                <span className="text-xs text-amber-700 dark:text-amber-300">
                  {t('itemPacksFrameworks.newerVersionAvailable', { packVersion: row.newerVersion.packVersion })}
                </span>
              )}
              {isOwn && (
                <span className="ml-auto flex items-center">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(row)}>
                    {t('itemPacksFrameworks.requirements')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('itemPacksFrameworks.remove', { name: row.name })}
                    onClick={() => setRemoving(row)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </span>
              )}
            </li>
          )
        })}
      </ul>
      <Button variant="outline" size="sm" onClick={() => setEditing('new')}>
        <Plus className="mr-1 h-4 w-4" />
        {t('itemPacksFrameworks.addRequirementSet')}
      </Button>

      {editing && (
        <ItemPacksFrameworkForm
          item={item}
          row={editing === 'new' ? undefined : editing}
          frameworks={frameworks.data.filter(
            (framework) => editing !== 'new' || !taken.has(framework.slug)
          )}
          onClose={() => setEditing(null)}
        />
      )}
      {switching && (
        <ItemPacksSwitch
          title={t('itemPacksFrameworks.switchTo', { name: switching.row.name, packVersion: switching.to.packVersion })}
          from={{ packId: switching.from.sourcePack, frameworkName: switching.from.name }}
          to={{ packId: switching.to.sourcePack, frameworkName: switching.to.name }}
          isPending={setFramework.isPending}
          error={setFramework.error}
          // No requirements sent: a chosen subset is kept, matched by section.
          onConfirm={() =>
            setFramework.mutate(
              { portfolioItem: item.id, framework: switching.to.id },
              {
                onSuccess: (result) => {
                  toast.success(t('itemPacksFrameworks.switchedTo', { packVersion: switching.to.packVersion }))
                  setToDecide(result.toDecideAgain)
                  setSwitching(null)
                },
              }
            )
          }
          onClose={() => {
            setFramework.reset()
            setSwitching(null)
          }}
        />
      )}
      {removing && (
        <ItemPacksRemove
          kind="requirements"
          row={removing}
          itemName={item.name}
          onClose={() => setRemoving(null)}
        />
      )}
      {toDecide.length > 0 && (
        <ToDecideDialog requirements={toDecide} onClose={() => setToDecide([])} />
      )}
    </section>
  )
}

function ToDecideDialog({
  requirements,
  onClose,
}: {
  requirements: RequirementToDecide[]
  onClose: () => void
}) {
  const { t } = useTranslation(['organization', 'common'])
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('toDecideDialog.toDecideAgain')}</DialogTitle>
          <DialogDescription>
            {t('toDecideDialog.theseRequirementsChangedOrAreGone')}
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-1 text-sm">
          {requirements.map((requirement) => (
            <li key={requirement.sectionCode}>
              <Trans
                t={t}
                i18nKey={
                  requirement.inNewVersion
                    ? 'toDecideDialog.requirementHasNewText'
                    : 'toDecideDialog.requirementIsGone'
                }
                values={{
                  code: requirement.sectionCode,
                  controls: requirement.controls.join(', '),
                }}
                components={{ code: <span className="font-medium" /> }}
              />
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button onClick={onClose}>{t('common:close')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
