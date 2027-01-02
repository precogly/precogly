import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { ChevronDown, ChevronRight, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { LibraryPackListItem } from '@/features/libraries/types/packs'
import type { PackGroup } from '../lib/versions'
import { packLabel } from '../lib/pack-types'
import { ByHandEntries } from './ByHandEntries'
import { contentSummaryLine } from './content-summary'
import { PackContents } from './PackContents'

const SOURCE_LABELS = { get uploaded() { return i18n.t('libraries:sourceLabels.uploaded') }, get 'by-hand'() { return i18n.t('libraries:sourceLabels.byHand') }, catalog: null }

/** One pack with its imported versions side by side. */
export function ImportedPackRow({
  group,
  itemNamesByVersion,
  isAdmin,
  onRemove,
}: {
  group: PackGroup
  /** The items a version, or one of its requirement sets, is set on. */
  itemNamesByVersion: Map<number, string[]>
  isAdmin: boolean
  onRemove: (pack: LibraryPackListItem) => void
}) {
  const { t } = useTranslation(['libraries', 'common'])
  const [openId, setOpenId] = useState<number | null>(null)
  const newest = group.versions[0]
  const isByHand = newest.source === 'by-hand'
  const sourceLabel = SOURCE_LABELS[newest.source]

  return (
    <section className="rounded-lg border" aria-label={group.name}>
      <div className="flex items-center gap-2 p-4 pb-2">
        <h3 className="font-semibold">{group.name}</h3>
        <span className="text-sm text-muted-foreground">{packLabel(newest.contentSummary)}</span>
        {sourceLabel && <Badge variant="outline">{sourceLabel}</Badge>}
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">{t('importedPackRow.version')}</TableHead>
            <TableHead>{t('importedPackRow.usedBy')}</TableHead>
            <TableHead>{t('importedPackRow.contents')}</TableHead>
            <TableHead className="text-right pr-4">{t('common:actions')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {group.versions.map((pack) => {
            const itemNames = itemNamesByVersion.get(pack.id) ?? []
            const isOpen = openId === pack.id
            return (
              <TableRow key={pack.id}>
                <TableCell className="pl-4 align-top">
                  {pack.version || t('importedPackRow.noVersions')}
                  {group.versions.length > 1 && pack.id === newest.id && (
                    <Badge variant="outline" className="ml-2">
                      {t('importedPackRow.newest')}
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="whitespace-normal align-top">
                  {t('importedPackRow.items', { count: pack.itemsUsing })}
                  {itemNames.length > 0 && (
                    <span className="block text-xs text-muted-foreground">
                      {t('importedPackRow.setOn', { itemNames: itemNames.join(', ') })}
                    </span>
                  )}
                </TableCell>
                <TableCell className="whitespace-normal align-top">
                  {contentSummaryLine(pack.contentSummary) || t('importedPackRow.nothing')}
                  {pack.taxonomyVersions.some((taxonomy) => taxonomy.version) && (
                    <span className="block text-xs text-muted-foreground">
                      {pack.taxonomyVersions
                        .map((taxonomy) => `${taxonomy.name} ${taxonomy.version}`)
                        .join(', ')}
                    </span>
                  )}
                  {pack.waitingFrameworks.length > 0 && (
                    <span
                      className="block text-xs text-amber-700 dark:text-amber-300"
                      data-testid="waiting-frameworks"
                    >
                      {t('importedPackRow.linksThatSwitchOnWhenYou', { map: pack.waitingFrameworks
                        .map((waiting) => `${waiting.frameworkSlug} (${waiting.mappingCount})`)
                        .join(', ') })}
                    </span>
                  )}
                </TableCell>
                <TableCell className="pr-4 text-right align-top">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-expanded={isOpen}
                    onClick={() => setOpenId(isOpen ? null : pack.id)}
                  >
                    {isOpen ? (
                      <ChevronDown className="mr-1 h-4 w-4" />
                    ) : (
                      <ChevronRight className="mr-1 h-4 w-4" />
                    )}
                    {t('importedPackRow.whatsInIt')}
                  </Button>
                  {isAdmin && !isByHand && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => onRemove(pack)}
                    >
                      <Trash2 className="mr-1 h-3 w-3" />
                      {t('common:remove')}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>

      {group.versions.some((pack) => pack.id === openId) && (
        <div className="border-t bg-muted/30 p-4">
          {isByHand && isAdmin ? <ByHandEntries /> : <PackContents packId={openId!} />}
        </div>
      )}
    </section>
  )
}
