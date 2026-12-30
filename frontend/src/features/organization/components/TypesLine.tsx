import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import type { NodeType } from '@/features/organization/types/organization'

/** "Types in order: ..." above a tree, with the way into "Edit types". */
export function TypesLine({ types, onEdit }: { types: NodeType[]; onEdit: () => void }) {
  const { t } = useTranslation('organization')
  const names = types.map((type) => (type.canNest ? t('typesLine.canNest', { name: type.name }) : type.name))
  return (
    <p>
      {t('typesLine.typesInOrder', { names: names.join(' · ') || t('typesLine.noneYet') })}
      <Button variant="link" size="sm" className="px-2" onClick={onEdit}>
        {t('typesLine.editTypes')}
      </Button>
    </p>
  )
}
