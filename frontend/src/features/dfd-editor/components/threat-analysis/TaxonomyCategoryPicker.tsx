/**
 * Pick a threat's categories (taxonomy entries): the model's methodologies as
 * one-click chips (STRIDE's six categories by default), and every taxonomy of
 * the item's packs behind a search box. Several can be picked. Picked badges
 * open the entry's reference (cwe.mitre.org, attack.mitre.org).
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Plus, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import {
  DEFAULT_METHODOLOGIES,
  getTaxonomyEntryBgClass,
  getTaxonomyEntryColor,
  type TaxonomyEntry,
} from '@/types/domain'
import { referenceLinkProps } from '@/components/shared/taxonomy-reference-link'
import { useThreatTaxonomies } from '@/features/threat-models/api/threats'
import { useThreatModel } from '@/features/threat-models/api/threat-models'
import {
  chipGroups,
  groupTaxonomyEntries,
  methodologyTaxonomySlugs,
  orderedSearchGroups,
  taxonomyEntryLabel,
  taxonomyEntrySearchText,
  toggleEntryId,
} from './taxonomy-picker-utils'

/** Taxonomy colouring as TaxonomyBadges does it: a class, or an inline colour for STRIDE. */
function taxonomyBadgeColor(entry: TaxonomyEntry) {
  const backgroundClass = getTaxonomyEntryBgClass(entry)
  if (backgroundClass) return { className: backgroundClass, style: undefined }
  const color = getTaxonomyEntryColor(entry)
  return { className: undefined, style: { borderColor: color, color } }
}

const REFERENCE_LINK_CLASS = 'cursor-pointer hover:opacity-80'

interface TaxonomyCategoryPickerProps {
  threatModelId: string
  /** Selected taxonomy entry ids. */
  value: number[]
  onChange: (entryIds: number[]) => void
  /** Those the threat has already, even when no pack of the item brings them. */
  knownEntries?: TaxonomyEntry[]
  disabled?: boolean
  className?: string
}

export function TaxonomyCategoryPicker({
  threatModelId,
  value,
  onChange,
  knownEntries = [],
  disabled = false,
  className,
}: TaxonomyCategoryPickerProps) {
  const { t } = useTranslation('dfd-editor')
  const [searchOpen, setSearchOpen] = useState(false)
  const { data: allEntries = [], isSuccess: hasLoaded } = useThreatTaxonomies(threatModelId)
  const { data: threatModel } = useThreatModel(threatModelId)
  const methodologies = threatModel?.methodologies ?? DEFAULT_METHODOLOGIES

  const groups = useMemo(() => groupTaxonomyEntries(allEntries), [allEntries])
  const quickSlugs = useMemo(() => methodologyTaxonomySlugs(methodologies, groups), [methodologies, groups])
  const chips = useMemo(() => chipGroups(groups, quickSlugs), [groups, quickSlugs])
  const searchGroups = useMemo(() => orderedSearchGroups(groups, quickSlugs), [groups, quickSlugs])

  const chipEntryIds = useMemo(
    () => new Set(chips.flatMap((group) => group.entries.map((entry) => entry.id))),
    [chips]
  )
  const entriesById = useMemo(
    () => new Map([...knownEntries, ...allEntries].map((entry) => [entry.id, entry])),
    [knownEntries, allEntries]
  )
  // Picked entries that have no chip: listed as removable badges.
  const otherSelected = value
    .filter((entryId) => !chipEntryIds.has(entryId))
    .map((entryId) => entriesById.get(entryId))
    .filter((entry): entry is TaxonomyEntry => !!entry)

  const toggle = (entry: TaxonomyEntry) => {
    if (disabled || entry.id === undefined) return
    onChange(toggleEntryId(value, entry.id))
  }

  return (
    <div className={cn('space-y-2', className)}>
      {chips.map((group) => (
        <div key={group.slug} className="space-y-1">
          <p className="text-xs text-muted-foreground">{group.name}</p>
          <div className="flex flex-wrap gap-1">
            {group.entries.map((entry) => {
              const selected = entry.id !== undefined && value.includes(entry.id)
              return (
                <Button
                  key={entry.id ?? entry.externalId}
                  type="button"
                  size="sm"
                  variant={selected ? 'default' : 'outline'}
                  className="h-7 gap-1 px-2 text-xs"
                  disabled={disabled}
                  aria-pressed={selected}
                  title={entry.title}
                  onClick={() => toggle(entry)}
                >
                  {taxonomyEntryLabel(entry)}
                </Button>
              )
            })}
          </div>
        </div>
      ))}

      {otherSelected.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {otherSelected.map((entry) => {
            const badgeColor = taxonomyBadgeColor(entry)
            return (
              <Badge
                key={entry.id}
                variant="outline"
                className={cn('gap-1 text-xs font-normal', badgeColor.className)}
                style={badgeColor.style}
              >
                {/* The link sits on the label so the remove button still only removes. */}
                <span
                  className={cn(entry.referenceUrl && REFERENCE_LINK_CLASS)}
                  title={entry.title}
                  {...referenceLinkProps(entry)}
                >
                  {taxonomyEntryLabel(entry)}
                </span>
                <button
                  type="button"
                  className="rounded-sm hover:text-destructive disabled:opacity-50"
                  aria-label={t('taxonomyCategoryPicker.remove', { taxonomyEntryLabel: taxonomyEntryLabel(entry) })}
                  disabled={disabled}
                  onClick={() => toggle(entry)}
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )
          })}
        </div>
      )}

      {hasLoaded && allEntries.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t('taxonomyCategoryPicker.noTaxonomiesAreSetOnThis')}</p>
      ) : (
      <Popover open={searchOpen} onOpenChange={setSearchOpen} modal>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="h-7 gap-1 text-xs" disabled={disabled}>
            <Plus className="h-3 w-3" />
            {chips.length > 0 ? t('taxonomyCategoryPicker.moreCategories') : t('taxonomyCategoryPicker.addCategory')}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[420px] p-0" align="start">
          <Command>
            <CommandInput placeholder={t('taxonomyCategoryPicker.searchByIdOrNameSuch')} />
            <CommandList className="max-h-72">
              <CommandEmpty>{t('taxonomyCategoryPicker.noCategoryMatches')}</CommandEmpty>
              {searchGroups.map((group) => (
                <CommandGroup key={group.slug} heading={group.name}>
                  {group.entries.map((entry) => {
                          const selected = entry.id !== undefined && value.includes(entry.id)
                    return (
                      <CommandItem
                        key={entry.id ?? entry.externalId}
                        // cmdk matches on the value; the id keeps equal titles apart.
                        value={`${taxonomyEntrySearchText(entry)} #${entry.id}`}
                        onSelect={() => toggle(entry)}
                        className="text-xs"
                      >
                        <Check className={cn('mr-2 h-3 w-3', selected ? 'opacity-100' : 'opacity-0')} />
                        <span className="truncate">{taxonomyEntryLabel(entry)}</span>
                      </CommandItem>
                    )
                  })}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      )}
    </div>
  )
}
