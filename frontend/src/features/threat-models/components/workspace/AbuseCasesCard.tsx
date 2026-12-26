import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import { useAbuseCases, useDeleteAbuseCase } from '@/features/threat-models/api/threat-models'
import { AbuseCaseDialog } from '@/features/threat-models/components/use-cases/AbuseCaseDialog'
import type { AbuseCase } from '@/features/threat-models/types/core'

export function AbuseCasesCard({ threatModelId, canEdit }: { threatModelId: string; canEdit: boolean }) {
  const { data: abuseCases = [] } = useAbuseCases(threatModelId)
  const deleteMutation = useDeleteAbuseCase(threatModelId)
  const [editing, setEditing] = useState<AbuseCase | 'new' | null>(null)
  const [deleting, setDeleting] = useState<AbuseCase | null>(null)

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium">Abuse cases</CardTitle>
          {canEdit && (
            <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => setEditing('new')}>
              <Plus className="h-3 w-3" />
              Abuse case
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {abuseCases.length === 0 ? (
          <p className="text-sm text-muted-foreground">No abuse cases.</p>
        ) : (
          <ul className="divide-y">
            {abuseCases.map((abuseCase) => (
              <li key={abuseCase.id} className="flex items-center gap-2 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{abuseCase.name}</div>
                  {abuseCase.threats.length > 0 && (
                    <div className="text-xs text-muted-foreground">
                      {abuseCase.threats.map((threat) => threat.displayNumber).join(', ')}
                    </div>
                  )}
                </div>
                {canEdit && (
                  <>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => setEditing(abuseCase)}
                      aria-label={`Edit ${abuseCase.name}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-destructive"
                      onClick={() => setDeleting(abuseCase)}
                      aria-label={`Delete ${abuseCase.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {editing && (
        <AbuseCaseDialog
          threatModelId={threatModelId}
          open
          onOpenChange={(open) => !open && setEditing(null)}
          abuseCase={editing === 'new' ? undefined : editing}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete "${deleting.name}"?`}
          description="The abuse case is removed from this model and from its exports."
          confirmLabel="Delete"
          isPending={deleteMutation.isPending}
          error={deleteMutation.error}
          onConfirm={() => deleteMutation.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
          onClose={() => setDeleting(null)}
        />
      )}
    </Card>
  )
}
