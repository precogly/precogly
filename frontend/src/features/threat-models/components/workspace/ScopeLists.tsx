/** Data assets and what is left out of scope. Each is edited in its own dialog. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { useDataAssets } from '@/features/threat-models/api/data-assets'
import { useOutOfScopeItems } from '@/features/threat-models/api/out-of-scope-items'
import type { Blueprint } from '@/features/threat-models/types/core'
import { AssetsModal } from './AssetsModal'
import { OutOfScopeModal } from './OutOfScopeModal'

interface ScopeListProps {
  threatModelId: string
  blueprints: Blueprint[]
  canEdit: boolean
}

export function DataAssetsList({ threatModelId, blueprints, canEdit }: ScopeListProps) {
  const { t } = useTranslation('threat-models')
  const { data: assets = [] } = useDataAssets(threatModelId)
  const [editing, setEditing] = useState(false)

  return (
    <div className="space-y-2">
      <p className="text-sm">
        {assets.length === 0 ? t('dataAssetsList.noDataAssets') : assets.map((asset) => asset.name).join(', ')}
      </p>
      {canEdit && (
        <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
          {t('dataAssetsList.editDataAssets')}
        </Button>
      )}
      {editing && (
        <AssetsModal
          open
          onOpenChange={setEditing}
          threatModelId={threatModelId}
          blueprints={blueprints}
          selectedBlueprintId={blueprints[0]?.id ?? null}
        />
      )}
    </div>
  )
}

export function OutOfScopeList({ threatModelId, blueprints, canEdit }: ScopeListProps) {
  const { t } = useTranslation('threat-models')
  const { data: items = [] } = useOutOfScopeItems(threatModelId)
  const [editing, setEditing] = useState(false)

  return (
    <div className="space-y-2">
      {items.length === 0 ? (
        <p className="text-sm">{t('outOfScopeList.nothingIsMarkedOutOfScope')}</p>
      ) : (
        <ul className="space-y-1">
          {items.map((item) => (
            <li key={item.id} className="text-sm">
              <span className="font-medium">{item.name}</span>
              {item.reason && <span className="text-muted-foreground"> · {item.reason}</span>}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
          {t('outOfScopeList.editOutOfScope')}
        </Button>
      )}
      {editing && (
        <OutOfScopeModal
          open
          onOpenChange={setEditing}
          threatModelId={threatModelId}
          blueprints={blueprints}
          selectedBlueprintId={blueprints[0]?.id ?? null}
        />
      )}
    </div>
  )
}
