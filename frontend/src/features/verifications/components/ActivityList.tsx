import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { ListState } from '@/features/organization/components/ListState'
import { errorMessage } from '@/lib/error-message'
import { formatDate } from '@/lib/format'
import { useActivity, useAddComment } from '../api/activity'
import type { ActivitySubject } from '../types/activity'
import { activityWords } from './activity-words'
import { personName } from './format'

export function ActivityList({
  subject,
  canComment = true,
  onDraftChange,
}: {
  subject: ActivitySubject
  canComment?: boolean
  /** Whether a comment is written and not sent. */
  onDraftChange?: (hasDraft: boolean) => void
}) {
  const { t } = useTranslation('verifications')
  const { data: entries, error } = useActivity(subject)

  return (
    <section className="space-y-3" aria-label={t('activityList.activity')}>
      <h3 className="font-semibold">{t('activityList.activity')}</h3>
      {canComment && <CommentBox subject={subject} onDraftChange={onDraftChange} />}
      {!entries ? (
        <ListState error={error} />
      ) : entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('activityList.nothingYet')}</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {entries.map((entry) => {
            const { action, note } = activityWords(entry)
            return (
              <li key={entry.id}>
                <span className="text-muted-foreground">{formatDate(entry.createdAt)}: </span>
                {personName(entry.actor) || t('activityList.precogly')} {action}
                {entry.client !== 'web' && (
                  <span className="text-muted-foreground">{' '}{t('activityList.via', { client: entry.client })}</span>
                )}
                {note && <p className="whitespace-pre-wrap text-muted-foreground">{note}</p>}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function CommentBox({
  subject,
  onDraftChange,
}: {
  subject: ActivitySubject
  onDraftChange?: (hasDraft: boolean) => void
}) {
  const { t } = useTranslation('verifications')
  const [text, setText] = useState('')
  const addComment = useAddComment()
  const change = (changed: string) => {
    setText(changed)
    onDraftChange?.(changed.trim() !== '')
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    addComment.mutate(
      { ...subject, text: text.trim() },
      {
        onSuccess: () => change(''),
        onError: (error) => toast.error(errorMessage(error)),
      }
    )
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <Textarea
        aria-label={t('commentBox.comment')}
        placeholder={t('commentBox.addAComment')}
        value={text}
        onChange={(event) => change(event.target.value)}
      />
      <Button type="submit" size="sm" disabled={!text.trim() || addComment.isPending}>
        {t('commentBox.comment')}
      </Button>
    </form>
  )
}
