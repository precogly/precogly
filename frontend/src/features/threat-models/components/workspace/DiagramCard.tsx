/** The primary diagram of a blueprint, the others, and "New diagram". */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ReadOnlyDFDViewer } from '@/components/shared/ReadOnlyDFDViewer'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import { useReferenceImages } from '@/features/threat-models/api/reference-images'
import { invalidateModels } from '@/features/threat-models/api/threat-models'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/error-message'
import type { ThreatModel } from '@/features/threat-models/types/core'
import { BlueprintSwitcher } from './BlueprintSwitcher'
import { resolveSelectedBlueprintId, showsBlueprintChoice } from './blueprint-utils'

export function DiagramCard({
  threatModel,
  canEdit,
  onOpenDetails,
}: {
  threatModel: ThreatModel
  canEdit: boolean
  onOpenDetails: () => void
}) {
  const { t } = useTranslation('threat-models')
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [askingReference, setAskingReference] = useState(false)
  const { data: images = [] } = useReferenceImages(String(threatModel.id))

  const blueprints = threatModel.blueprints ?? []
  const requested = Number(searchParams.get('blueprint')) || null
  const blueprintId = resolveSelectedBlueprintId(requested, blueprints)
  const diagrams = (threatModel.dfds ?? []).filter(
    (dfd) => !showsBlueprintChoice(blueprints) || !dfd.blueprint || dfd.blueprint === blueprintId
  )
  const primary = diagrams.find((dfd) => dfd.isPrimary) ?? diagrams[0]
  const others = diagrams.filter((dfd) => dfd !== primary)
  const diagramPath = (diagramId: string) => `/threat-models/${threatModel.id}/diagrams/${diagramId}`

  const create = useMutation({
    mutationFn: () =>
      api.post<{ id: string }>('/diagrams/create_for_threat_model/', {
        threatModelId: threatModel.id,
        name: t('diagramCard.diagram', { count: (threatModel.dfds?.length ?? 0) + 1 }),
        ...(blueprintId !== null ? { blueprintId } : {}),
        canvas_data: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
      }),
    onSuccess: (diagram) => {
      invalidateModels(queryClient)
      navigate(diagramPath(diagram.id))
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const newDiagramButton = canEdit && (
    <Button
      variant="outline"
      size="sm"
      className="h-7 gap-1 text-xs"
      disabled={create.isPending}
      onClick={() => (primary ? setAskingReference(true) : create.mutate())}
    >
      <Plus className="h-3 w-3" />
      {t('diagramCard.newDiagram')}
    </Button>
  )

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm font-medium">
            {t('diagramCard.primaryDiagram')}
            {primary ? ` · ${primary.name}` : ''}
          </CardTitle>
          <div className="flex items-center gap-2">
            {showsBlueprintChoice(blueprints) && (
              <BlueprintSwitcher
                blueprints={blueprints}
                selectedBlueprintId={blueprintId}
                onSelect={(selected) =>
                  setSearchParams({ blueprint: String(selected) }, { replace: true })
                }
              />
            )}
            {primary && (
              <Link to={diagramPath(primary.id)} className="text-sm underline">
                {t('diagramCard.open')}
              </Link>
            )}
            {newDiagramButton}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {primary ? (
          <div className="h-80 rounded-md border">
            <ReadOnlyDFDViewer key={primary.id} canvasData={primary.canvasData ?? {}} className="h-full" />
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {canEdit
              ? t('diagramCard.noDiagramsYetCreateOneTo')
              : t('diagramCard.noDiagramsYet')}
          </p>
        )}
        {others.length > 0 && (
          <p className="text-sm">
            <span className="text-muted-foreground">{t('diagramCard.referenceDiagrams')}{' '}</span>
            {others.map((diagram) => (
              <Link key={diagram.id} to={diagramPath(diagram.id)} className="mr-3 underline">
                {diagram.name}
              </Link>
            ))}
          </p>
        )}
        {images.length > 0 && (
          <Button variant="link" size="sm" className="h-auto p-0 underline" onClick={onOpenDetails}>
            {t('diagramCard.referenceImages', { count: images.length })}
          </Button>
        )}
      </CardContent>
      {askingReference && (
        <ConfirmDialog
          title={t('diagramCard.createAReferenceDiagram')}
          description={t('diagramCard.thisThreatModelAlreadyHasA')}
          confirmLabel={t('diagramCard.createReferenceDiagram')}
          isPending={create.isPending}
          error={create.error}
          onConfirm={() => create.mutate()}
          onClose={() => setAskingReference(false)}
        />
      )}
    </Card>
  )
}
