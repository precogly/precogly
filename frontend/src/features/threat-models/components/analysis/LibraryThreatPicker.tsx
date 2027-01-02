import { useDeferredValue, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { SeverityBadge } from '@/components/shared/StatusBadges'
import { TaxonomyBadges } from '@/components/shared/TaxonomyBadges'
import { useAiAvailability, useSuggestThreats } from '@/features/ai/api/suggest'
import { AiErrorState } from '@/features/ai/components/AiErrorState'
import { OwlToggle } from '@/features/ai/components/OwlToggle'
import { useModelTargets } from '@/features/dfd-editor/components/threat-analysis/useModelTargets'
import { errorMessage } from '@/lib/error-message'
import {
  useBringBackSuggestion,
  useDismissSuggestion,
  useDismissedSuggestions,
  useSuggestedThreats,
  useThreatAnalysis,
  useThreatLibrary,
} from '../../api/threats'
import type { TargetRef, Threat } from '../../types/threat'
import {
  alreadyThere,
  rankedRows,
  rowKey,
  searchRows,
  suggestedRows,
  type LibraryRow,
} from './library-threats'

export type PickedThreat = LibraryRow

/** What the item's packs suggest here, most severe first. Searching looks
 *  through all of the item's packs. */
export function LibraryThreatPicker({
  threatModelId,
  targets,
  placeName,
  picked,
  single,
  onPick,
}: {
  threatModelId: string
  targets: TargetRef[]
  placeName?: string
  picked: PickedThreat[]
  single: boolean
  onPick: (picked: PickedThreat[]) => void
}) {
  const { t } = useTranslation('threat-models')
  const [typed, setTyped] = useState('')
  const search = useDeferredValue(typed.trim())
  const [ranked, setRanked] = useState(false)
  const suggestions = useSuggestedThreats(threatModelId)
  const library = useThreatLibrary(threatModelId, search)
  const { data: analysis } = useThreatAnalysis(threatModelId)
  const { byKey } = useModelTargets(threatModelId)
  const dismiss = useDismissSuggestion()

  const component = targets.length === 1 && targets[0].type === 'component' ? targets[0].id : null
  const { data: ai } = useAiAvailability(component)
  const askAi = useSuggestThreats()

  const suggested = suggestedRows(suggestions.data, targets)
  const showRanking = ranked && !search
  const rows = search
    ? searchRows(library.data ?? [], suggested)
    : showRanking
      ? rankedRows(askAi.data?.suggestions ?? [], suggested)
      : suggested
  const isLoading = search ? library.isLoading : showRanking ? askAi.isPending : suggestions.isLoading
  const pickedKeys = new Set(picked.map(rowKey))

  const toggle = (row: LibraryRow) => {
    if (pickedKeys.has(rowKey(row))) onPick(picked.filter((entry) => rowKey(entry) !== rowKey(row)))
    else onPick(single ? [row] : [...picked, row])
  }

  const notRelevant = (row: LibraryRow) => {
    if (!row.target) return
    onPick(picked.filter((entry) => rowKey(entry) !== rowKey(row)))
    dismiss.mutate(
      row.target.type === 'component'
        ? { component: row.target.id, threatLibrary: row.threat.id }
        : { flow: row.target.id, threatLibrary: row.threat.id },
      { onError: (error) => toast.error(errorMessage(error)) }
    )
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label={t('libraryThreatPicker.searchTheItemsPacks')}
          placeholder={t('libraryThreatPicker.searchAllTheItemsPacks')}
          className="pl-9"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          // Enter searches; it must not add what was ticked before.
          onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
        />
      </div>
      <div className="flex min-h-8 items-center justify-between text-xs text-muted-foreground">
        <span>
          {search
            ? t('libraryThreatPicker.everythingThatMatches')
            : t('libraryThreatPicker.suggestedForMostSevereFirst', { placeName: placeName ?? t('libraryThreatPicker.thisThreatModel') })}
        </span>
        {component !== null && !search && (
          <OwlToggle
            label={t('libraryThreatPicker.rank')}
            tooltip={ranked ? t('libraryThreatPicker.showThemBySeverity') : t('libraryThreatPicker.askTheAiWhichMatterMost')}
            active={ranked}
            pending={askAi.isPending}
            unavailable={!ai?.available}
            onChange={(next) => {
              setRanked(next)
              if (next && !askAi.data) askAi.mutate(component)
            }}
          />
        )}
      </div>

      <div className="h-64 overflow-y-auto rounded-md border">
        {isLoading ? (
          <Loader2 className="mx-auto my-10 h-5 w-5 animate-spin text-muted-foreground" />
        ) : showRanking && askAi.error ? (
          <AiErrorState
            error={askAi.error}
            fallbackMessage={t('libraryThreatPicker.somethingWentWrongRankingThese')}
            onRetry={() => component !== null && askAi.mutate(component)}
          />
        ) : rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {search
              ? t('libraryThreatPicker.nothingInTheItemsPacksMatches')
              : t('libraryThreatPicker.nothingLeftToSuggestHereSearch')}
          </p>
        ) : (
          <ul className="divide-y">
            {rows.map((row) => (
              <LibraryThreatRow
                key={rowKey(row)}
                row={row}
                place={
                  row.target && targets.length !== 1
                    ? byKey.get(`${row.target.type}:${row.target.id}`)?.label
                    : undefined
                }
                there={alreadyThere(row.threat, analysis?.threats ?? [])}
                isPicked={pickedKeys.has(rowKey(row))}
                onToggle={() => toggle(row)}
                onNotRelevant={row.target ? () => notRelevant(row) : undefined}
              />
            ))}
          </ul>
        )}
      </div>
      {!search && <NotRelevantList threatModelId={threatModelId} targets={targets} />}
    </div>
  )
}

function LibraryThreatRow({
  row,
  place,
  there,
  isPicked,
  onToggle,
  onNotRelevant,
}: {
  row: LibraryRow
  place?: string
  there: Threat[]
  isPicked: boolean
  onToggle: () => void
  onNotRelevant?: () => void
}) {
  const { t } = useTranslation('threat-models')
  const { threat, severity, rationale } = row
  // Another copy is possible, but nobody should add one without noticing.
  const needsAddAgain = there.length > 0 && !isPicked

  return (
    <li className="flex items-start gap-2 p-2 text-sm">
      {needsAddAgain ? (
        <span className="w-4 shrink-0" />
      ) : (
        <Checkbox
          className="mt-0.5"
          checked={isPicked}
          onCheckedChange={onToggle}
          aria-label={threat.name}
        />
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <button
          type="button"
          className="text-left font-medium disabled:font-normal disabled:text-muted-foreground"
          title={threat.description}
          disabled={needsAddAgain}
          onClick={onToggle}
        >
          {threat.name}
        </button>
        {rationale && <p className="text-xs">{rationale}</p>}
        <p className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
          {[place, threat.sourcePackName].filter(Boolean).join(' · ')}
          {there.length > 0 && (
            <>
              <span>
                {t('libraryThreatRow.already', { map: there.map(({ displayNumber }) => displayNumber).join(', ') })}
              </span>
              {needsAddAgain && (
                <button type="button" className="text-primary hover:underline" onClick={onToggle}>
                  {t('libraryThreatRow.addAgain')}
                </button>
              )}
            </>
          )}
          {onNotRelevant && (
            <button type="button" className="hover:underline" onClick={onNotRelevant}>
              {t('libraryThreatRow.notRelevant')}
            </button>
          )}
        </p>
        <TaxonomyBadges entries={threat.taxonomyEntries} maxVisible={3} size="sm" />
      </div>
      {severity && <SeverityBadge severity={severity} />}
    </li>
  )
}

function NotRelevantList({
  threatModelId,
  targets,
}: {
  threatModelId: string
  targets: TargetRef[]
}) {
  const { t } = useTranslation('threat-models')
  const [open, setOpen] = useState(false)
  const { data: dismissed = [] } = useDismissedSuggestions(threatModelId)
  const bringBack = useBringBackSuggestion()
  const here = dismissed.filter(
    (row) =>
      row.threat === null &&
      (targets.length === 0 ||
        targets.some(
          ({ type, id }) =>
            (type === 'component' && row.component === id) || (type === 'flow' && row.flow === id)
        ))
  )
  if (here.length === 0) return null

  return (
    <div className="text-xs text-muted-foreground">
      <button type="button" className="hover:underline" onClick={() => setOpen(!open)}>
        {t('notRelevantList.markedNotRelevant', { count: here.length })}
      </button>
      {open && (
        <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto">
          {here.map((row) => (
            <li key={row.id} className="flex items-center gap-2">
              {row.name}
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0 text-xs"
                disabled={bringBack.isPending}
                onClick={() => bringBack.mutate(row.id)}
              >
                {t('notRelevantList.bringBack')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
