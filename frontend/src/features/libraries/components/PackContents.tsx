import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { SvgIcon } from '@/features/dfd-editor/components/SvgIcon'
import { FRAMEWORK_KIND_LABELS } from '@/features/compliance/types/compliance'
import { useComponentLibraries, usePackTemplates } from '@/features/libraries/api/libraries'
import { usePack, usePackPreview } from '@/features/libraries/api/packs'
import { errorMessage } from '@/lib/error-message'

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  if (count === 0) return null
  return (
    <div className="space-y-1">
      <h4 className="text-sm font-medium">
        {title} ({count})
      </h4>
      <ul className="max-h-60 space-y-1 overflow-y-auto text-sm text-muted-foreground">
        {children}
      </ul>
    </div>
  )
}

/** Everything in one imported version. */
export function PackContents({ packId }: { packId: number }) {
  const { t } = useTranslation(['libraries', 'common'])
  const pack = usePack(packId)
  const preview = usePackPreview(packId)
  const components = useComponentLibraries()
  const templates = usePackTemplates(packId)

  const error = pack.error ?? preview.error ?? components.error ?? templates.error
  if (error) return <p className="text-sm text-destructive">{errorMessage(error)}</p>
  if (!pack.data || !preview.data || !components.data || !templates.data) {
    return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
  }

  const ownComponents = components.data.filter((component) => component.sourcePack === packId)
  const { threats, countermeasures, requirements, taxonomies } = preview.data

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Section title={t('common:components')} count={ownComponents.length}>
        {ownComponents.map((component) => (
          <li key={component.id} className="flex items-center gap-2">
            {component.iconSvg && <SvgIcon svg={component.iconSvg} className="h-4 w-4 shrink-0" />}
            <span className="truncate">{component.name}</span>
          </li>
        ))}
      </Section>
      <Section title={t('common:threats')} count={threats.length}>
        {threats.map((threat) => (
          <li key={threat.slug}>{threat.name}</li>
        ))}
      </Section>
      <Section title={t('packPreview.countermeasures')} count={countermeasures.length}>
        {countermeasures.map((countermeasure) => (
          <li key={countermeasure.slug}>{countermeasure.name}</li>
        ))}
      </Section>
      <Section title={t('packPreview.requirementSets')} count={pack.data.frameworks.length}>
        {pack.data.frameworks.map((framework) => {
          const requirementCount = requirements.filter(
            (requirement) => requirement.frameworkName === framework.name
          ).length
          return (
            <li key={framework.id}>
              <span className="text-foreground">
                {framework.name} {framework.version}
              </span>{' '}
              <Badge variant="outline">{FRAMEWORK_KIND_LABELS[framework.kind]}</Badge>{' '}
              {t('packPreview.requirements', { requirementCount })}
            </li>
          )
        })}
      </Section>
      <Section title={t('packPreview.templates')} count={templates.data.length}>
        {templates.data.map((template) => (
          <li key={template.id}>{template.name}</li>
        ))}
      </Section>
      <Section title={t('packPreview.taxonomies')} count={taxonomies.length}>
        {taxonomies.map((taxonomy) => (
          <li key={taxonomy.slug}>
            {t('packPreview.entries', { name: taxonomy.name, version: taxonomy.version, entryCount: taxonomy.entryCount })}
          </li>
        ))}
      </Section>
    </div>
  )
}
