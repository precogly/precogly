import { Link } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { errorMessage } from '@/lib/error-message'
import {
  useSetupChecklist,
  useUpdateSetupChecklist,
} from '@/features/organization/api/organizations'
import type { SetupStep } from '@/features/organization/types/organization'

interface StepInfo {
  title: string
  note: string
  href: string
  /** Ticked once an Admin has looked: there may be nothing to add. */
  doneByLooking?: boolean
}

const STEPS: Record<SetupStep, StepInfo> = {
  'library-packs': {
    title: 'Import library packs',
    note: 'Threats, controls and frameworks such as PCI DSS',
    href: '/libraries',
  },
  'org-units': {
    title: 'Build the OU tree',
    note: 'Your departments and teams',
    href: '/settings/org-units',
  },
  portfolio: {
    title: 'Build the portfolio tree',
    note: 'Your products and systems, each with an owner',
    href: '/settings/portfolio',
  },
  'org-unit-access': {
    title: 'Give OUs access',
    note: 'Only for OUs that work on items they do not own',
    href: '/settings/org-unit-access',
    doneByLooking: true,
  },
  email: {
    title: 'Set up email',
    note: 'For invitations and password resets. Without it you copy links instead.',
    href: '/settings/organization',
    doneByLooking: true,
  },
  people: {
    title: 'Add people to OUs',
    note: 'With a preset for what they can do',
    href: '/settings/people',
  },
  settings: {
    title: 'Choose organization settings',
    note: 'Threat model sign-off, second approver and Risk Assessments',
    href: '/settings/organization',
    doneByLooking: true,
  },
}

export function SetupChecklistCard() {
  const { isAdmin, organization } = useWorkspace()
  const { data: checklist } = useSetupChecklist(isAdmin)
  const updateChecklist = useUpdateSetupChecklist()

  if (!isAdmin || !checklist || checklist.hidden) return null

  const organizationName = organization?.name ?? 'Your organization'
  const total = checklist.steps.length
  const doneCount = checklist.steps.filter((step) => step.done).length
  const allDone = doneCount === total

  const hideButton = (
    <Button
      variant="ghost"
      size="sm"
      disabled={updateChecklist.isPending}
      onClick={() =>
        updateChecklist.mutate(
          { hidden: true },
          { onError: (error) => toast.error(errorMessage(error)) }
        )
      }
    >
      Hide
    </Button>
  )

  const secondAdminHint = !checklist.hasSecondAdmin && (
    <p className="text-sm text-muted-foreground">
      <Link to="/settings/people" className="underline text-foreground">
        Make a second person Admin
      </Link>
      , so nobody is locked out if you lose access.
    </p>
  )

  if (allDone) {
    return (
      <Card>
        <CardContent className="space-y-2">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600 dark:text-green-400" />
            <p className="flex-1 text-sm">
              {organizationName} is set up. {doneCount} of {total} done. Next: open an item and add
              its first threat model.
            </p>
            {hideButton}
          </div>
          {secondAdminHint}
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between">
          <div>
            <CardTitle>Set up {organizationName}</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              {doneCount} of {total} done · every step is optional
            </p>
          </div>
          {hideButton}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <ol className="space-y-2">
          {checklist.steps.map((step, index) => {
            const info = STEPS[step.id]
            return (
              <li key={step.id} className="flex items-center gap-3">
                <span className="flex w-5 shrink-0 justify-center text-sm text-muted-foreground">
                  {step.done ? (
                    <CheckCircle2
                      aria-label="Done"
                      className="h-4 w-4 text-green-600 dark:text-green-400"
                    />
                  ) : (
                    index + 1
                  )}
                </span>
                <div className="flex-1 text-sm">
                  <span className="font-medium">{info.title}</span>{' '}
                  <span className="text-muted-foreground">{info.note}</span>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link
                    to={info.href}
                    aria-label={`Open: ${info.title}`}
                    onClick={() => {
                      if (info.doneByLooking && !step.done) {
                        updateChecklist.mutate({ reviewed: step.id })
                      }
                    }}
                  >
                    Open
                  </Link>
                </Button>
              </li>
            )
          })}
        </ol>
        {secondAdminHint}
      </CardContent>
    </Card>
  )
}
