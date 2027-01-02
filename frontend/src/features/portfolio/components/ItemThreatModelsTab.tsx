import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { MoreHorizontal, Plus, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { errorMessage } from '@/lib/error-message'
import {
  useBringBackThreatModel,
  useItemThreatModels,
  useMakeMainThreatModel,
  type ListedThreatModel,
} from '@/features/portfolio/api/item-threat-models'
import { ImportTmBomDialog } from '@/features/portfolio/components/ImportTmBomDialog'
import {
  RemoveThreatModelDialog,
  type RemoveAction,
} from '@/features/portfolio/components/RemoveThreatModelDialog'
import { ThreatModelHistory } from '@/features/portfolio/components/ThreatModelHistory'
import { lastVersionLabel, signOffLabel } from '@/features/portfolio/lib/figures'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { REVIEW_KIND_LABELS } from '@/features/portfolio/types/sign-off'
import { CreateThreatModelDialog } from '@/features/threat-models/components/CreateThreatModelDialog'

export function ItemThreatModelsTab({ item }: { item: PortfolioItem }) {
  const { t } = useTranslation(['portfolio', 'common'])
  const { organization } = useWorkspace()
  const { data: models = [], isLoading, isError, error } = useItemThreatModels(item.id)
  const [isCreating, setIsCreating] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [showRetired, setShowRetired] = useState(false)
  const [historyId, setHistoryId] = useState<number | null>(null)
  const [removing, setRemoving] = useState<{
    model: ListedThreatModel
    action: RemoveAction
  } | null>(null)

  const level = item.myLevels?.threatModels
  const canEdit = level === 'write' || level === 'approve'
  const retiredCount = models.filter((model) => model.retiredAt).length
  const shown = models
    .filter((model) => showRetired || !model.retiredAt)
    .sort(
      (first, second) =>
        Number(second.isMain) - Number(first.isMain) || first.name.localeCompare(second.name)
    )
  const historyModel = shown.find((model) => model.id === historyId) ?? shown[0]
  const approves = organization?.threatModelSignoff === 'security-approves'

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{t('itemThreatModelsTab.threatModels', { count: models.length - retiredCount })}</CardTitle>
            <div className="flex flex-wrap items-center gap-3">
              {retiredCount > 0 && (
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="show-retired-models"
                    checked={showRetired}
                    onCheckedChange={(checked) => setShowRetired(checked === true)}
                  />
                  <Label htmlFor="show-retired-models" className="font-normal">
                    {t('itemThreatModelsTab.showRetired', { retiredCount })}
                  </Label>
                </div>
              )}
              {canEdit && (
                <>
                  <Button onClick={() => setIsCreating(true)}>
                    <Plus className="mr-2 h-4 w-4" />
                    {t('itemThreatModelsTab.newThreatModel')}
                  </Button>
                  <Button variant="outline" onClick={() => setIsImporting(true)}>
                    <Upload className="mr-2 h-4 w-4" />
                    {t('itemThreatModelsTab.importTmBom')}
                  </Button>
                </>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : isError ? (
            <p className="text-sm text-destructive">{errorMessage(error)}</p>
          ) : shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('itemThreatModelsTab.noThreatModelsYet')}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('itemThreatModelsTab.threatModel')}</TableHead>
                  <TableHead>{t('common:status')}</TableHead>
                  <TableHead>{approves ? t('itemThreatModelsTab.lastApproved') : t('itemThreatModelsTab.lastAttested')}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((model) => (
                  <ThreatModelRow
                    key={model.id}
                    model={model}
                    canEdit={canEdit}
                    onHistory={() => setHistoryId(model.id)}
                    onRemove={(action) => setRemoving({ model, action })}
                  />
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {historyModel && <ThreatModelHistory key={historyModel.id} model={historyModel} />}

      <CreateThreatModelDialog
        portfolioItemId={item.id}
        open={isCreating}
        onOpenChange={setIsCreating}
      />
      {isImporting && (
        <ImportTmBomDialog portfolioItemId={item.id} onClose={() => setIsImporting(false)} />
      )}
      {removing && (
        <RemoveThreatModelDialog
          itemId={item.id}
          model={removing.model}
          action={removing.action}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  )
}

function ThreatModelRow({
  model,
  canEdit,
  onHistory,
  onRemove,
}: {
  model: ListedThreatModel
  canEdit: boolean
  onHistory: () => void
  onRemove: (action: RemoveAction) => void
}) {
  const { t } = useTranslation(['portfolio', 'common'])
  const { isAdmin } = useWorkspace()
  const makeMain = useMakeMainThreatModel()
  const bringBack = useBringBackThreatModel()
  const showError = (failure: unknown) => toast.error(errorMessage(failure))
  const { lastVersion, lastReview } = model.signOff
  // Once a version is signed, only an Admin may delete the model.
  const canDelete = !lastVersion || isAdmin

  return (
    <TableRow>
      <TableCell>
        <Link to={`/threat-models/${model.id}`} className="font-medium hover:underline">
          {model.name}
        </Link>
        {model.isMain && (
          <Badge variant="secondary" className="ml-2">
            {t('threatModelRow.main')}
          </Badge>
        )}
        {model.retiredAt && (
          <Badge variant="outline" className="ml-2">
            {t('threatModelRow.retired')}
          </Badge>
        )}
      </TableCell>
      <TableCell>
        {signOffLabel(model.signOff)}
        {lastReview && (
          <p className="text-xs text-muted-foreground">
            {REVIEW_KIND_LABELS[lastReview.kind]} · {lastReview.reviewer}
          </p>
        )}
      </TableCell>
      <TableCell className="text-muted-foreground">{lastVersionLabel(lastVersion)}</TableCell>
      <TableCell className="text-right">
        <Button variant="ghost" size="sm" onClick={onHistory}>
          {t('threatModelRow.history')}
        </Button>
        {canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <MoreHorizontal className="h-4 w-4" />
                <span className="sr-only">{t('threatModelRow.actionsFor', { name: model.name })}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {model.retiredAt ? (
                <DropdownMenuItem
                  onSelect={() => bringBack.mutate(model.id, { onError: showError })}
                >
                  {t('threatModelRow.bringBack')}
                </DropdownMenuItem>
              ) : (
                <>
                  {!model.isMain && (
                    <DropdownMenuItem
                      onSelect={() => makeMain.mutate(model.id, { onError: showError })}
                    >
                      {t('threatModelRow.makeMain')}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onSelect={() => onRemove('retire')}>{t('threatModelRow.retire')}</DropdownMenuItem>
                </>
              )}
              {canDelete && (
                <DropdownMenuItem
                  onSelect={() => onRemove('delete')}
                  className="text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-400"
                >
                  {t('common:delete')}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </TableCell>
    </TableRow>
  )
}
