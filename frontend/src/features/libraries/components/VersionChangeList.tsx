import { useTranslation } from 'react-i18next'
import { hasChanges, type VersionChanges } from '../lib/version-changes'

const KINDS: Array<keyof VersionChanges> = ['added', 'changed', 'removed']

/** One kind of entry: what the other version adds, changes and drops. */
export function VersionChangeList({ title, changes }: { title: string; changes: VersionChanges }) {
  const { t } = useTranslation('libraries')
  if (!hasChanges(changes)) return null
  return (
    <div className="space-y-1">
      <h4 className="text-sm font-medium">{title}</h4>
      {KINDS.filter((kind) => changes[kind].length > 0).map((kind) => (
        <details key={kind} className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            {t(`versionChangeList.${kind}`, { count: changes[kind].length })}
          </summary>
          <ul className="list-disc pl-8">
            {changes[kind].map((entry, index) => (
              <li key={`${entry}-${index}`}>{entry}</li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  )
}
