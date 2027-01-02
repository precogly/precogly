/** Activity lists and comments. backend/apps/controls/views.py */

import { useQuery } from '@tanstack/react-query'
import { api, getPage } from '@/lib/api'
import { useVerificationMutation } from './controls'
import type { ActivityEntry, ActivitySubject } from '../types/activity'

export const activityKeys = {
  all: ['activity'] as const,
  subject: (subject: ActivitySubject) => ['activity', subject] as const,
}

export function useActivity(subject: ActivitySubject) {
  const [[name, id]] = Object.entries(subject)
  return useQuery({
    queryKey: activityKeys.subject(subject),
    queryFn: async () =>
      (await getPage<ActivityEntry>(`/activity/?${name}=${id}`, { pageSize: 200 })).results,
  })
}

export function useAddComment() {
  return useVerificationMutation((input: ActivitySubject & { text: string }) =>
    api.post<ActivityEntry>('/activity/', input)
  )
}
