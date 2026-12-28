/** Everything descriptive about a threat model. The Overview shows only status. */

import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ChoiceField } from '@/features/organization/components/ChoiceField'
import { DeleteThreatModelDialog } from '@/features/threat-models/components/DeleteThreatModelDialog'
import { useDeleteThreatModel } from '@/features/threat-models/api/threat-models'
import { errorMessage } from '@/lib/error-message'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import type { ThreatModel } from '@/features/threat-models/types/core'
import { AbuseCasesCard } from './AbuseCasesCard'
import { AssumptionsEditor } from './AssumptionsEditor'
import { resolveSelectedBlueprintId, showsBlueprintChoice, sortBlueprints } from './blueprint-utils'
import { BusinessObjectivesList } from './BusinessObjectivesList'
import { ManageBlueprintsModal } from './ManageBlueprintsModal'
import { ModelBasicsForm } from './ModelBasicsForm'
import { ReferenceImagesSection } from './ReferenceImagesSection'
import { RelatedModelsSection } from './RelatedModelsSection'
import { DataAssetsList, OutOfScopeList } from './ScopeLists'
import { UseCasesCard } from './UseCasesCard'

export function DetailsDialog({
  threatModel,
  canEdit,
  onClose,
}: {
  threatModel: ThreatModel
  canEdit: boolean
  onClose: () => void
}) {
  const threatModelId = threatModel.id
  const blueprints = threatModel.blueprints ?? []
  const scope = { threatModelId, blueprints, canEdit }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Details</DialogTitle>
          <DialogDescription>
            What {threatModel.name} covers and what it takes as true.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Section title="Scope and context">
            <ModelBasicsForm threatModel={threatModel} canEdit={canEdit} />
          </Section>
          <Section title="Data assets">
            <DataAssetsList {...scope} />
          </Section>
          <Section title="Out of scope">
            <OutOfScopeList {...scope} />
          </Section>
          <UseCasesCard threatModelId={threatModelId} canEdit={canEdit} />
          <AbuseCasesCard threatModelId={threatModelId} canEdit={canEdit} />
          <Section title="Assumptions">
            <Assumptions threatModel={threatModel} canEdit={canEdit} />
          </Section>
          <Section title="Business objectives">
            <BusinessObjectivesList threatModel={threatModel} />
          </Section>
          <Section title="Reference images">
            <ReferenceImagesSection threatModelId={threatModelId} canEdit={canEdit} />
          </Section>
          <Section title="Related models">
            <RelatedModelsSection threatModel={threatModel} canEdit={canEdit} />
          </Section>
          <Section title="Blueprints">
            <Blueprints threatModel={threatModel} canEdit={canEdit} />
          </Section>
          <Section title="Library packs">
            <p className="text-sm">
              {threatModel.libraryPacks?.length
                ? threatModel.libraryPacks.map((pack) => `${pack.name} ${pack.version}`).join(', ')
                : 'No library packs.'}
            </p>
            <p className="text-xs text-muted-foreground">
              An Admin, or an admin of the OU that owns the item, sets them under Details on the item.
            </p>
          </Section>
          {threatModel.serialNumber && (
            <p className="break-all text-xs text-muted-foreground">
              Serial number: {threatModel.serialNumber}
            </p>
          )}
          {canEdit && <DeleteOrRetire threatModel={threatModel} />}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">{children}</CardContent>
    </Card>
  )
}

function Assumptions({ threatModel, canEdit }: { threatModel: ThreatModel; canEdit: boolean }) {
  const blueprints = threatModel.blueprints ?? []
  const [choice, setChoice] = useState<number | null>(null)
  const blueprintId = resolveSelectedBlueprintId(choice, blueprints)

  return (
    <>
      {showsBlueprintChoice(blueprints) && (
        <ChoiceField
          label="Blueprint"
          value={String(blueprintId)}
          choices={sortBlueprints(blueprints).map((blueprint) => ({
            value: String(blueprint.id),
            label: blueprint.name,
          }))}
          onChange={(value) => setChoice(Number(value))}
        />
      )}
      <AssumptionsEditor
        threatModelId={threatModel.id}
        blueprintId={blueprintId}
        portfolioItemId={threatModel.portfolioItem}
        canEdit={canEdit}
      />
    </>
  )
}

function Blueprints({ threatModel, canEdit }: { threatModel: ThreatModel; canEdit: boolean }) {
  const [managing, setManaging] = useState(false)
  const blueprints = threatModel.blueprints ?? []

  return (
    <>
      <p className="text-sm">{sortBlueprints(blueprints).map((blueprint) => blueprint.name).join(', ')}</p>
      {canEdit && (
        <Button variant="outline" size="sm" onClick={() => setManaging(true)}>
          Manage blueprints
        </Button>
      )}
      {managing && (
        <ManageBlueprintsModal
          open
          onOpenChange={setManaging}
          threatModelId={threatModel.id}
          blueprints={blueprints}
        />
      )}
    </>
  )
}

function DeleteOrRetire({ threatModel }: { threatModel: ThreatModel }) {
  const [open, setOpen] = useState(false)
  const deleteModel = useDeleteThreatModel()
  const navigate = useNavigate()

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
        onClick={() => setOpen(true)}
      >
        Delete or retire
      </Button>
      <DeleteThreatModelDialog
        threatModel={threatModel}
        open={open}
        onOpenChange={setOpen}
        isDeleting={deleteModel.isPending}
        onConfirm={(newMain) =>
          deleteModel.mutate(
            { id: threatModel.id, newMain },
            {
              onSuccess: () => navigate(`/portfolio/${threatModel.portfolioItem}/threat-models`),
              onError: (error) => toast.error(errorMessage(error)),
            }
          )
        }
      />
    </>
  )
}
