import { useState, type FormEvent } from 'react'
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
}: {
  subject: ActivitySubject
  canComment?: boolean
}) {
  const { data: entries, error } = useActivity(subject)

  return (
    <section className="space-y-3" aria-label="Activity">
      <h3 className="font-semibold">Activity</h3>
      {canComment && <CommentBox subject={subject} />}
      {!entries ? (
        <ListState error={error} />
      ) : entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {entries.map((entry) => {
            const { action, note } = activityWords(entry)
            return (
              <li key={entry.id}>
                <span className="text-muted-foreground">{formatDate(entry.createdAt)}: </span>
                {personName(entry.actor) || 'Precogly'} {action}
                {entry.client !== 'web' && (
                  <span className="text-muted-foreground"> via {entry.client}</span>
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

function CommentBox({ subject }: { subject: ActivitySubject }) {
  const [text, setText] = useState('')
  const addComment = useAddComment()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    addComment.mutate(
      { ...subject, text: text.trim() },
      {
        onSuccess: () => setText(''),
        onError: (error) => toast.error(errorMessage(error)),
      }
    )
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <Textarea
        aria-label="Comment"
        placeholder="Add a comment"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <Button type="submit" size="sm" disabled={!text.trim() || addComment.isPending}>
        Comment
      </Button>
    </form>
  )
}
