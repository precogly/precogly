import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronsUpDown, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { useItemPeople } from '@/features/portfolio/api/portfolio'
import type { Person } from '@/features/organization/types/organization'
import type { Owned } from '@/types/verification'

export type OwnerValue = Pick<Owned, 'owner' | 'ownerName'>

/** An owner: someone who can reach the item, or a name typed by hand. */
export function OwnerField({
  id,
  portfolioItemId,
  value,
  currentPerson,
  onChange,
  disabled,
}: {
  id?: string
  portfolioItemId: number | undefined
  value: OwnerValue
  /** The saved owner, shown until the list of people has loaded. */
  currentPerson?: Person | null
  onChange: (value: OwnerValue) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const { data: people = [] } = useItemPeople(portfolioItemId)
  const person =
    people.find((candidate) => candidate.id === value.owner) ??
    (currentPerson?.id === value.owner ? currentPerson : undefined)
  const label = person ? person.name || person.email : value.ownerName
  const typedName = search.trim()

  const choose = (owner: OwnerValue) => {
    onChange(owner)
    setSearch('')
    setOpen(false)
  }

  return (
    <div className="flex items-center gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className="w-full justify-between font-normal"
          >
            <span className={cn('truncate', !label && 'text-muted-foreground')}>
              {label || t('ownerField.noOwner')}
            </span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-80 p-0" align="start">
          <Command>
            <CommandInput
              value={search}
              onValueChange={setSearch}
              placeholder={t('ownerField.searchOrTypeAName')}
            />
            <CommandList className="max-h-72">
              <CommandGroup>
                {people.map((candidate) => (
                  <CommandItem
                    key={candidate.id}
                    value={`${candidate.name} ${candidate.email}`}
                    onSelect={() => choose({ owner: candidate.id, ownerName: '' })}
                  >
                    <Check
                      className={cn('h-4 w-4', candidate.id !== value.owner && 'opacity-0')}
                    />
                    <span className="truncate">{candidate.name || candidate.email}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {candidate.name ? candidate.email : ''}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
              {typedName && (
                <CommandGroup forceMount>
                  <CommandItem
                    forceMount
                    value={`use-name ${typedName}`}
                    onSelect={() => choose({ owner: null, ownerName: typedName })}
                  >
                    {t('ownerField.useTheName', { typedName })}
                  </CommandItem>
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {label && !disabled && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('ownerField.removeTheOwner')}
          onClick={() => choose({ owner: null, ownerName: '' })}
        >
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  )
}
