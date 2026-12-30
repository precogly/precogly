/** What two copies of a threat model differ in: a line per kind, then the fields. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Button } from '@/components/ui/button'
import type { ChangeGroup, ComparedObject } from '@/features/threat-models/types/core'

function fieldLabel(field: string): string {
  return field
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]/g, ' ')
    .toLowerCase()
}

function valueText(value: unknown): string {
  if (value === null || value === undefined || value === '') return i18n.t('threat-models:changeGroups.nothing')
  if (Array.isArray(value)) return value.length ? value.map(valueText).join(', ') : i18n.t('threat-models:changeGroups.nothing')
  if (typeof value === 'object') {
    return Object.entries(value)
      .map(([key, entry]) => `${fieldLabel(key)}: ${valueText(entry)}`)
      .join('; ')
  }
  return String(value)
}

const KINDS_OF_CHANGE = [
  { key: 'added', get label() { return i18n.t('threat-models:kindsOfChange.added') }, sign: '+', className: 'text-green-700 dark:text-green-300' },
  { key: 'changed', get label() { return i18n.t('threat-models:kindsOfChange.changed') }, sign: '~', className: 'text-amber-700 dark:text-amber-300' },
  { key: 'removed', get label() { return i18n.t('threat-models:kindsOfChange.removed') }, sign: '−', className: 'text-red-700 dark:text-red-300' },
] as const

export function ChangeGroups({ groups }: { groups: ChangeGroup[] }) {
  const { t } = useTranslation('threat-models')
  const [showFields, setShowFields] = useState(false)

  if (groups.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('changeGroups.noDifferences')}</p>
  }
  const hasFields = groups.some((group) => group.changed.length > 0)

  return (
    <div className="space-y-3">
      {groups.map((group) => (
        <section key={group.group} aria-label={group.group}>
          <h4 className="text-sm font-medium">{group.group}</h4>
          <ul className="mt-1 space-y-1 text-sm">
            {KINDS_OF_CHANGE.flatMap(({ key, label, sign, className }) =>
              group[key].map((object: ComparedObject) => (
                <li key={`${key}-${object.refId}`}>
                  <span className={className} title={label}>
                    <span aria-hidden>{sign} </span>
                    <span className="sr-only">{label} </span>
                  </span>
                  {object.name}
                  {key === 'changed' && showFields && (
                    <ul className="ml-4 text-xs text-muted-foreground">
                      {object.fields?.map((change) => (
                        <li key={change.field} className="break-words">
                          {fieldLabel(change.field)}: {valueText(change.before)} →{' '}
                          {valueText(change.after)}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))
            )}
          </ul>
        </section>
      ))}
      {hasFields && (
        <Button type="button" variant="outline" size="sm" onClick={() => setShowFields(!showFields)}>
          {showFields ? t('changeGroups.hideChangedFields') : t('changeGroups.showChangedFields')}
        </Button>
      )}
    </div>
  )
}
