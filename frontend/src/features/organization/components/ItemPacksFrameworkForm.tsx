import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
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
  const { t } = useTranslation(['organization', 'common'])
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
      values={{ frameworkId, onlySome, picked }}
      title={row ? t('itemPacksFrameworkForm.on', { name: row.name, item: item.name }) : t('itemPacksFrameworkForm.addARequirementSetTo', { name: item.name })}
      submitLabel={row ? t('common:save') : t('common:add')}
      isPending={setFramework.isPending}
      canSubmit={framework !== undefined && (!onlySome || picked.length > 0)}
      error={setFramework.error ?? requirements.error}
      className="sm:max-w-2xl"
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
              toast.success(t('itemPacksFrameworkForm.saved', { name: framework.name }))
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
              {t('itemPacksFrameworkForm.allRequirements', { requirementCount: framework.requirementCount })}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <RadioGroupItem value="some" />
              {t('itemPacksFrameworkForm.onlySomeTickWholeSectionsOr')}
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
              {t('itemPacksFrameworkForm.requirementsItemsToMeet', { requirements: size.data.requirements, items: size.data.items, toMeet: size.data.toMeet })}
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
  const { t } = useTranslation('organization')
  return (
    <div className="space-y-2">
      <Label htmlFor="framework">{t('frameworkSelect.requirementSet')}</Label>
      <Select value={value ? String(value) : ''} onValueChange={(chosen) => onChange(Number(chosen))}>
        <SelectTrigger id="framework" className="w-full">
          <SelectValue placeholder={t('frameworkSelect.chooseOne')} />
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
                      {framework.packVersion
                        ? t('frameworkSelect.optionWithPack', {
                            name: framework.name,
                            version: framework.version,
                            packVersion: framework.packVersion,
                            count: framework.requirementCount,
                          })
                        : t('frameworkSelect.option', {
                            name: framework.name,
                            version: framework.version,
                            count: framework.requirementCount,
                          })}
                    </SelectItem>
                  ))}
              </SelectGroup>
            ))}
        </SelectContent>
      </Select>
      {frameworks.length === 0 && (
        <p className="text-xs text-muted-foreground">
          {t('frameworkSelect.noOtherRequirementSetIsImported')}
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
  const { t } = useTranslation('organization')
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
        aria-label={t('requirementChoices.searchRequirements')}
        placeholder={t('requirementChoices.searchRequirements')}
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
                  aria-label={t('requirementChoices.section', { name: section.name })}
                  checked={chosen === ids.length ? true : chosen > 0 ? 'indeterminate' : false}
                  onClick={(event) => event.stopPropagation()}
                  onCheckedChange={(checked) => tick(ids, checked === true)}
                />
                <Trans t={t} i18nKey="requirementChoices.sectionOf" count={ids.length} values={{ name: section.name, chosen }} components={{ span: <span className="text-muted-foreground" /> }} />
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
