import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import { ownerLabel } from '@/lib/owner-label'
import { formatDate } from '@/lib/format'
import { CONTROL_STATUS_LABELS } from '@/types/verification'
import { useDeleteResponse } from '../api/risks'
import { STRATEGY_LABELS, type RiskDetail, type RiskResponse } from '../types/risk'
import { ResponseFormDialog } from './ResponseFormDialog'

export function RiskResponses({
  risk,
  onOpenControl,
}: {
  risk: RiskDetail
  onOpenControl: (controlId: number) => void
}) {
  const { t } = useTranslation(['risks', 'common'])
  const [editing, setEditing] = useState<RiskResponse | 'new' | null>(null)
  const [deleting, setDeleting] = useState<RiskResponse | null>(null)
  const remove = useDeleteResponse()

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base">{t('riskResponses.responses')}</CardTitle>
        {risk.canEdit && (
          <Button size="sm" variant="outline" onClick={() => setEditing('new')}>
            <Plus className="mr-1 h-4 w-4" />
            {t('riskResponses.response')}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {risk.responses.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {t('riskResponses.noResponseYetReduceAcceptShare')}
          </p>
        )}
        {risk.responses.map((response) => (
          <div key={response.id} className="space-y-1 rounded-md border p-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="font-medium">{STRATEGY_LABELS[response.strategy]}</span>
              <Badge variant="secondary">{CONTROL_STATUS_LABELS[response.status]}</Badge>
              {risk.canEdit && (
                <span className="ml-auto">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={t('riskResponses.editTheResponse')}
                    onClick={() => setEditing(response)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={t('riskResponses.deleteTheResponse')}
                    onClick={() => setDeleting(response)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </span>
              )}
            </div>
            {response.description && (
              <p className="whitespace-pre-wrap">{response.description}</p>
            )}
            {response.controls.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {response.controls.map((control) => (
                  <li key={control.id}>
                    <Button
                      variant="link"
                      className="h-auto p-0"
                      onClick={() => onOpenControl(control.id)}
                    >
                      {control.displayNumber} {control.name}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-muted-foreground">
              {[
                ownerLabel(response),
                response.targetDate && t('riskResponses.by', { date: formatDate(response.targetDate) }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        ))}
      </CardContent>
      {editing && (
        <ResponseFormDialog
          risk={risk}
          response={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={t('riskResponses.deleteThisResponse')}
          description={t('riskResponses.theResponseIsRemovedFromThe', { strategy: STRATEGY_LABELS[deleting.strategy] })}
          confirmLabel={t('common:delete')}
          isPending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
          onClose={() => {
            remove.reset()
            setDeleting(null)
          }}
        />
      )}
    </Card>
  )
}
