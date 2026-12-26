import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/error-message'
import { ChangeList } from '@/features/organization/components/ChangeList'
import { ListState } from '@/features/organization/components/ListState'
import {
  useAllThreatModelChanges,
  useThreatModelChanges,
  useThreatModelVersions,
  type ListedThreatModel,
} from '@/features/portfolio/api/item-threat-models'
import { formatDay } from '@/features/portfolio/lib/figures'
import { notesSince } from '@/features/portfolio/lib/history'
import {
  REVIEW_KIND_LABELS,
  SIGN_METHOD_LABELS,
  type ThreatModelVersion,
} from '@/features/portfolio/types/sign-off'
import { slugify } from '@/features/reports/utils/wordHelpers'

const personName = (person: { name: string; email: string } | null) =>
  person?.name || person?.email || ''

async function exportVersion(model: ListedThreatModel, number: number) {
  try {
    const document_ = await api.get<unknown>(
      `/threat-models/${model.id}/versions/${number}/export/cyclonedx/`
    )
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(document_, null, 2)], { type: 'application/json' })
    )
    const link = document.createElement('a')
    link.href = url
    link.download = `${slugify(model.name)}-v${number}.cdx.json`
    link.click()
    URL.revokeObjectURL(url)
  } catch (failure) {
    toast.error(errorMessage(failure))
  }
}

export function ThreatModelHistory({ model }: { model: ListedThreatModel }) {
  const versions = useThreatModelVersions(model.id)
  const changes = useThreatModelChanges(model.id)
  const [showsAll, setShowsAll] = useState(false)

  const rows = (versions.data ?? [])
    .filter((version) => version.state !== 'replaced')
    .sort((first, second) => second.id - first.id)
  const signed = rows.filter((version) => version.number !== null)
  const lastSigned = signed[0]
  const notes = notesSince(changes.data?.results ?? [], lastSigned?.lastChange ?? null)

  return (
    <Card>
      <CardHeader>
        <CardTitle>History: {model.name}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {versions.isLoading || changes.isLoading || versions.error || changes.error ? (
          <ListState error={versions.error ?? changes.error} />
        ) : rows.length === 0 && notes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No versions or notes yet.</p>
        ) : (
          <ul className="divide-y text-sm">
            {rows
              .filter(
                (version) =>
                  version.number === null && (!lastSigned || version.id > lastSigned.id)
              )
              .map((version) => (
                <VersionRow key={version.id} version={version} />
              ))}
            {notes.map(({ note, changes: count }) => (
              <li key={note.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  Note: "{note.summary}" · {formatDay(note.createdAt)}
                  {note.actor && ` · ${personName(note.actor)}`}
                </span>
                <span className="text-muted-foreground">
                  {count} {count === 1 ? 'change' : 'changes'}
                </span>
              </li>
            ))}
            {signed.map((version) => (
              <VersionRow key={version.id} version={version} />
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-expanded={showsAll}
            onClick={() => setShowsAll(!showsAll)}
          >
            {showsAll ? 'Hide changes' : 'Show all changes'}
          </Button>
          {lastSigned?.number != null && (
            <>
              <Button variant="outline" size="sm" asChild>
                <Link to={`/threat-models/${model.id}/versions/${lastSigned.number}`}>
                  Compare with v{lastSigned.number}
                </Link>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => exportVersion(model, lastSigned.number as number)}
              >
                <Download className="mr-2 h-4 w-4" />
                Export v{lastSigned.number}
              </Button>
            </>
          )}
        </div>
        {showsAll && <AllChanges threatModelId={model.id} />}
      </CardContent>
    </Card>
  )
}

function AllChanges({ threatModelId }: { threatModelId: number }) {
  const changes = useAllThreatModelChanges(threatModelId)
  return (
    <ChangeList
      label="All changes"
      query={changes}
      lines={changes.data?.pages
        .flatMap((page) => page.results)
        .map((change) => ({
          id: change.id,
          createdAt: change.createdAt,
          person: change.actor,
          words: change.kind === 'note' ? `added the note "${change.summary}"` : change.summary,
          client: change.client,
        }))}
    />
  )
}

function versionHeadline(version: ThreatModelVersion) {
  if (version.number === null) {
    const state = version.state === 'changes-requested' ? 'Changes requested' : 'In review'
    return `${state}, submitted ${formatDay(version.submittedAt)} · ${personName(version.submittedBy)}`
  }
  const word = version.state === 'approved' ? 'approved' : 'attested'
  return `v${version.number} ${word} ${formatDay(version.signedAt)} · ${personName(version.signedBy)}`
}

function VersionRow({ version }: { version: ThreatModelVersion }) {
  const link = version.number ?? (version.state === 'in-review' ? 'review' : null)
  const method = SIGN_METHOD_LABELS[version.signMethod]
  return (
    <li className="space-y-1 py-2">
      <p>
        {link === null ? (
          versionHeadline(version)
        ) : (
          <Link
            to={`/threat-models/${version.threatModel}/versions/${link}`}
            className="font-medium hover:underline"
          >
            {versionHeadline(version)}
          </Link>
        )}
      </p>
      {(version.signMethod === 'self' || version.signMethod === 'admin-override') && (
        <p className="text-muted-foreground">
          {method}
          {version.overrideReason && `: ${version.overrideReason}`}
        </p>
      )}
      {version.note && <p className="text-muted-foreground">{version.note}</p>}
      {version.reviews.map((review) => (
        <p key={review.id} className="text-muted-foreground">
          {REVIEW_KIND_LABELS[review.kind]} · {personName(review.reviewer)} ·{' '}
          {formatDay(review.createdAt)}
          {review.comment && `: ${review.comment}`}
        </p>
      ))}
    </li>
  )
}
