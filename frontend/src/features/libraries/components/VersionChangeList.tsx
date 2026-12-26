import { hasChanges, type VersionChanges } from '../lib/version-changes'

const HEADINGS: Array<{ key: keyof VersionChanges; label: string }> = [
  { key: 'added', label: 'added' },
  { key: 'changed', label: 'changed' },
  { key: 'removed', label: 'removed' },
]

/** One kind of entry: what the other version adds, changes and drops. */
export function VersionChangeList({ title, changes }: { title: string; changes: VersionChanges }) {
  if (!hasChanges(changes)) return null
  return (
    <div className="space-y-1">
      <h4 className="text-sm font-medium">{title}</h4>
      {HEADINGS.filter(({ key }) => changes[key].length > 0).map(({ key, label }) => (
        <details key={key} className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            {changes[key].length} {label}
          </summary>
          <ul className="list-disc pl-8">
            {changes[key].map((entry, index) => (
              <li key={`${entry}-${index}`}>{entry}</li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  )
}
