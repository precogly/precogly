import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useFrameworkRequirements } from '@/features/compliance/api/compliance'
import {
  FRAMEWORK_KIND_LABELS,
  type Framework,
  type FrameworkKind,
  type FrameworkRequirement,
} from '@/features/compliance/types/compliance'
import { requirementText } from '@/features/compliance/lib/requirement-text'
import { useFrameworkSize, useSetItemFramework } from '@/features/libraries/api/item-packs'
import type { ItemFramework } from '@/features/libraries/types/packs'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { sectionsOf } from '../lib/framework-sections'
import { FormDialog } from './FormDialog'

/** Sets a requirement set on an item, whole or in part. With `row`, changes which part. */
export function ItemPacksFrameworkForm({
  item,
  row,
  frameworks,
  onClose,
}: {
  item: PortfolioItem
  row?: ItemFramework
  frameworks: Framework[]
  onClose: () => void
}) {
  const setFramework = useSetItemFramework()
  const [frameworkId, setFrameworkId] = useState<number | null>(row?.framework ?? null)
  const [onlySome, setOnlySome] = useState(row ? !row.includesAll : false)
  const [picked, setPicked] = useState<number[]>(row?.requirements ?? [])
  const framework = frameworks.find((candidate) => candidate.id === frameworkId)
  const requirements = useFrameworkRequirements(frameworkId)
  const count = onlySome ? picked.length : (framework?.requirementCount ?? 0)
  const size = useFrameworkSize(item.id, count)

  return (
    <FormDialog
      title={row ? `${row.name} on ${item.name}` : `Add a requirement set to ${item.name}`}
      submitLabel={row ? 'Save' : 'Add'}
      isPending={setFramework.isPending}
      canSubmit={framework !== undefined && (!onlySome || picked.length > 0)}
      error={setFramework.error ?? requirements.error}
      className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
      onSubmit={() =>
        framework &&
        setFramework.mutate(
          {
            portfolioItem: item.id,
            framework: framework.id,
            ...(onlySome && { requirements: picked }),
          },
          {
            onSuccess: () => {
              toast.success(`Saved ${framework.name}`)
              onClose()
            },
          }
        )
      }
      onClose={onClose}
    >
      {!row && (
        <FrameworkSelect
          frameworks={frameworks}
          value={frameworkId}
          onChange={(id) => {
            setFrameworkId(id)
            setPicked([])
          }}
        />
      )}
      {framework && (
        <>
          <RadioGroup
            value={onlySome ? 'some' : 'all'}
            onValueChange={(value) => setOnlySome(value === 'some')}
          >
            <label className="flex items-center gap-2 text-sm">
              <RadioGroupItem value="all" />
              All requirements ({framework.requirementCount})
            </label>
            <label className="flex items-center gap-2 text-sm">
              <RadioGroupItem value="some" />
              Only some: tick whole sections or single requirements
            </label>
          </RadioGroup>
          {onlySome &&
            (requirements.data ? (
              <RequirementChoices
                requirements={requirements.data}
                picked={picked}
                onChange={setPicked}
              />
            ) : (
              <Loader2 className="h-5 w-5 animate-spin" />
            ))}
          {size.data && count > 0 && (
            <p className="text-sm text-muted-foreground">
              {size.data.requirements} requirements × {size.data.items} items = {size.data.toMeet} to
              meet
            </p>
          )}
        </>
      )}
    </FormDialog>
  )
}

/** Grouped by kind. Each version of a set is its own choice. */
function FrameworkSelect({
  frameworks,
  value,
  onChange,
}: {
  frameworks: Framework[]
  value: number | null
  onChange: (frameworkId: number) => void
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor="framework">Requirement set</Label>
      <Select value={value ? String(value) : ''} onValueChange={(chosen) => onChange(Number(chosen))}>
        <SelectTrigger id="framework" className="w-full">
          <SelectValue placeholder="Choose one" />
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(FRAMEWORK_KIND_LABELS) as FrameworkKind[])
            .filter((kind) => frameworks.some((framework) => framework.kind === kind))
            .map((kind) => (
              <SelectGroup key={kind}>
                <SelectLabel>{FRAMEWORK_KIND_LABELS[kind]}</SelectLabel>
                {frameworks
                  .filter((framework) => framework.kind === kind)
                  .map((framework) => (
                    <SelectItem key={framework.id} value={String(framework.id)}>
                      {framework.name} {framework.version}
                      {framework.packVersion && ` (pack ${framework.packVersion})`},{' '}
                      {framework.requirementCount} requirements
                    </SelectItem>
                  ))}
              </SelectGroup>
            ))}
        </SelectContent>
      </Select>
      {frameworks.length === 0 && (
        <p className="text-xs text-muted-foreground">
          No other requirement set is imported. Import one on the Libraries page.
        </p>
      )}
    </div>
  )
}

function RequirementChoices({
  requirements,
  picked,
  onChange,
}: {
  requirements: FrameworkRequirement[]
  picked: number[]
  onChange: (picked: number[]) => void
}) {
  const [search, setSearch] = useState('')
  const wanted = search.trim().toLowerCase()
  const sections = sectionsOf(
    requirements.filter((requirement) =>
      `${requirement.sectionCode} ${requirementText(requirement)}`.toLowerCase().includes(wanted)
    )
  )
  const tick = (ids: number[], checked: boolean) =>
    onChange(
      checked
        ? [...new Set([...picked, ...ids])]
        : picked.filter((requirementId) => !ids.includes(requirementId))
    )

  return (
    <div className="space-y-2">
      <Input
        aria-label="Search requirements"
        placeholder="Search requirements"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div className="max-h-[45vh] space-y-1 overflow-y-auto rounded-md border p-2">
        {sections.map((section) => {
          const ids = section.requirements.map((requirement) => requirement.id)
          const chosen = ids.filter((id) => picked.includes(id)).length
          return (
            // Open, so the texts show at once. A search opens those a person closed.
            <details key={`${section.name}-${wanted !== ''}`} open>
              <summary className="cursor-pointer text-sm">
                <Checkbox
                  className="mr-2 align-middle"
                  aria-label={`Section ${section.name}`}
                  checked={chosen === ids.length ? true : chosen > 0 ? 'indeterminate' : false}
                  onClick={(event) => event.stopPropagation()}
                  onCheckedChange={(checked) => tick(ids, checked === true)}
                />
                Section {section.name}
                <span className="text-muted-foreground">
                  {' '}
                  · {chosen} of {ids.length}
                </span>
              </summary>
              <div className="space-y-1 py-1 pl-6">
                {section.requirements.map((requirement) => (
                  <label key={requirement.id} className="flex items-start gap-2 text-sm">
                    <Checkbox
                      className="mt-0.5"
                      checked={picked.includes(requirement.id)}
                      onCheckedChange={(checked) => tick([requirement.id], checked === true)}
                    />
                    <span>
                      <span className="font-medium">{requirement.sectionCode}</span>{' '}
                      {requirementText(requirement)}
                    </span>
                  </label>
                ))}
              </div>
            </details>
          )
        })}
      </div>
    </div>
  )
}
