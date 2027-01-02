/** Picks a blueprint. Shown only when the threat model has more than one. */

import { useTranslation } from 'react-i18next'
import { ChevronDown, Layers } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { Blueprint } from '@/features/threat-models/types/core'
import { showsBlueprintChoice, sortBlueprints } from './blueprint-utils'

interface BlueprintSwitcherProps {
  blueprints: Blueprint[]
  selectedBlueprintId: number | null
  onSelect: (blueprintId: number) => void
}

export function BlueprintSwitcher({
  blueprints,
  selectedBlueprintId,
  onSelect,
}: BlueprintSwitcherProps) {
  const { t } = useTranslation(['threat-models', 'common'])
  if (!showsBlueprintChoice(blueprints)) return null
  const ordered = sortBlueprints(blueprints)
  const selected = ordered.find((blueprint) => blueprint.id === selectedBlueprintId) ?? ordered[0]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" data-testid="blueprint-switcher">
          <Layers className="h-3 w-3" />
          <span className="text-muted-foreground">{t('blueprintSwitcher.blueprint')}</span>
          <span className="max-w-[200px] truncate">{selected?.name ?? t('common:none')}</span>
          <ChevronDown className="h-3 w-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[220px]">
        <DropdownMenuLabel className="text-xs">{t('blueprintSwitcher.blueprints')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={selected ? String(selected.id) : ''}
          onValueChange={(value) => onSelect(Number(value))}
        >
          {ordered.map((blueprint) => (
            <DropdownMenuRadioItem key={blueprint.id} value={String(blueprint.id)} className="text-xs">
              {blueprint.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
