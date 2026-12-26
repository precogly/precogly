import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { errorMessage } from '@/lib/error-message'
import {
  useAddReferencedModel,
  useRemoveReferencedModel,
  useThreatModels,
} from '@/features/threat-models/api/threat-models'
import type { ThreatModel } from '@/features/threat-models/types/core'
import { ManageThreatModelsModal } from './ManageThreatModelsModal'
import { relationSentence } from './relation-utils'

export function RelatedModelsSection({ threatModel, canEdit }: { threatModel: ThreatModel; canEdit: boolean }) {
  const [managing, setManaging] = useState(false)
  const related = threatModel.relatedModels ?? []

  return (
    <div className="space-y-2">
      {related.length === 0 ? (
        <p className="text-sm">No related models.</p>
      ) : (
        <ul className="space-y-1">
          {related.map((relationship) => (
            <li key={relationship.id}>
              <Link to={`/threat-models/${relationship.model.id}`} className="text-sm hover:underline">
                {relationSentence(relationship)}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <Button variant="outline" size="sm" onClick={() => setManaging(true)}>
          Manage related models
        </Button>
      )}
      {managing && <ManageRelated threatModel={threatModel} onClose={() => setManaging(false)} />}
    </div>
  )
}

function ManageRelated({ threatModel, onClose }: { threatModel: ThreatModel; onClose: () => void }) {
  const { data: allModels = [] } = useThreatModels()
  const add = useAddReferencedModel()
  const remove = useRemoveReferencedModel()
  const threatModelId = threatModel.id

  return (
    <ManageThreatModelsModal
      open
      onOpenChange={(open) => !open && onClose()}
      relatedModels={threatModel.relatedModels ?? []}
      availableModels={allModels}
      currentModelId={threatModelId}
      isAdding={add.isPending}
      onAdd={async (targetModelId, relationType) => {
        try {
          await add.mutateAsync({ threatModelId, targetModelId, relationType })
        } catch (error) {
          // A refusal carries `{error}`.
          const body = error instanceof ApiError ? (error.data as { error?: string } | undefined) : undefined
          throw new Error(body?.error ?? errorMessage(error, 'Could not link the model'))
        }
      }}
      onRemove={(targetModelId, relationType) =>
        remove.mutate({ threatModelId, targetModelId, relationType })
      }
    />
  )
}
