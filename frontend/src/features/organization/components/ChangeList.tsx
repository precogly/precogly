import { useTranslation } from 'react-i18next'
import type { UseInfiniteQueryResult } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format'
import { ListState } from '@/features/organization/components/ListState'
import type { Person } from '@/features/organization/types/organization'

export interface ChangeLine {
  id: number
  createdAt: string
  /** Nobody when Precogly did it. */
  person: Person | null
  /** Follows the name: "added T14 Card data leaks". */
  words: string
  /** "web", or the app it came through, such as Claude Code. */
  client?: string
}

/** Who did what and when, newest first, a page at a time. */
export function ChangeList({
  label,
  lines,
  query,
}: {
  label: string
  lines: ChangeLine[] | undefined
  query: Pick<
    UseInfiniteQueryResult,
    'error' | 'hasNextPage' | 'isFetchingNextPage' | 'fetchNextPage'
  >
}) {
  const { t } = useTranslation('organization')
  if (!lines) return <ListState error={query.error} />
  if (lines.length === 0) return <p className="text-sm text-muted-foreground">{t('changeList.nothingYet')}</p>

  return (
    <div className="space-y-3">
      <ul className="divide-y text-sm" aria-label={label}>
        {lines.map((line) => (
          <li key={line.id} className="flex gap-4 py-2">
            <time dateTime={line.createdAt} className="w-44 shrink-0 text-muted-foreground">
              {formatDateTime(line.createdAt)}
            </time>
            <span className="min-w-0 break-words">
              <span className="font-medium">
                {line.person?.name || line.person?.email || t('changeList.precogly')}
              </span>{' '}
              {line.words}
              {line.client && line.client !== 'web' && (
                <span className="text-muted-foreground">{' '}{t('changeList.via', { client: line.client })}</span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {query.hasNextPage && (
        <Button
          variant="outline"
          size="sm"
          disabled={query.isFetchingNextPage}
          onClick={() => query.fetchNextPage()}
        >
          {t('changeList.showOlderChanges')}
        </Button>
      )}
    </div>
  )
}
