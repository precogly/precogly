import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { CsvTree } from '@/features/organization/api/tree-csv'
import type { NodeType } from '@/features/organization/types/organization'
import { SettingsPageHeader } from './SettingsPageHeader'
import { TreeCsvButtons } from './TreeCsvButtons'
import { TypesLine } from './TypesLine'

/** The top of a tree page. The organization names its types before it adds
 * anything, so that nobody builds a tree on words that aren't theirs. */
export function TreePageHeader({
  tree,
  title,
  types,
  hasNodes,
  addLabel,
  onAdd,
  onEditTypes,
}: {
  tree: CsvTree
  title: string
  types: NodeType[]
  /** Whether the tree holds more than its root. */
  hasNodes: boolean
  addLabel: string
  onAdd: () => void
  onEditTypes: () => void
}) {
  const { t } = useTranslation('organization')
  if (types.length === 0 && !hasNodes) {
    return (
      <SettingsPageHeader
        title={title}
        description={t('treePageHeader.firstNameTheTypesYourOrganization')}
        actions={
          <>
            <TreeCsvButtons tree={tree} hasNodes={hasNodes} />
            <Button onClick={onEditTypes}>{t('treePageHeader.defineYourTypes')}</Button>
          </>
        }
      />
    )
  }
  return (
    <SettingsPageHeader
      title={title}
      description={<TypesLine types={types} onEdit={onEditTypes} />}
      actions={
        <>
          <TreeCsvButtons tree={tree} hasNodes={hasNodes} />
          <Button onClick={onAdd}>
            <Plus className="mr-1 h-4 w-4" />
            {addLabel}
          </Button>
        </>
      }
    />
  )
}
