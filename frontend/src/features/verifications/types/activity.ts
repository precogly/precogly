/** backend/apps/controls/serializers.py */

import type { Person } from '@/features/organization/types/organization'

export type ActivitySubject =
  | { control: number }
  | { requirement: number }
  | { evidence: number }
  | { risk: number }

export type ActivityKind =
  | 'created'
  | 'edited'
  | 'status-changed'
  | 'linked'
  | 'unlinked'
  | 'evidence'
  | 'reviewed'
  | 'requested'
  | 'decided'
  | 'closed'
  | 'reopened'
  | 'comment'

export interface ActivityEntry {
  id: number
  control: number | null
  requirement: number | null
  evidence: number | null
  risk: number | null
  kind: ActivityKind
  text: string
  details: Record<string, unknown>
  /** Null when Precogly did it. */
  actor: Person | null
  client: string
  createdAt: string
}
