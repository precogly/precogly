import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { errorMessage } from '@/lib/error-message'
import {
  useSetupChecklist,
  useUpdateSetupChecklist,
} from '@/features/organization/api/organizations'
import type { SetupStep } from '@/features/organization/types/organization'
import { usePortfolioItems } from '@/features/portfolio/api/portfolio'

interface StepInfo {
  title: string
  why: string
  href: string
}

/** ``firstModels`` is where the first product or system keeps its threat models. */
const stepsFor = (firstModels: string): Record<SetupStep, StepInfo> => ({
  'library-pack': {
    title: 'Choose your components, requirements and taxonomies',
    why: 'Components suggest threats and controls while you draw. Taxonomies are optional.',
    href: '/libraries',
  },
  'portfolio-types': {
    title: 'Define your portfolio types',
    why: 'Your own words for what you build and run, such as Product and System.',
    href: '/settings/portfolio',
  },
  'first-item': {
    title: 'Add a product or system',
    why: 'Every threat model belongs to one. Start with one you know well.',
    href: '/settings/portfolio',
  },
  'first-diagram': {
    title: 'Draw its first threat model',
    why: 'Threats attach to the parts of the diagram.',
    href: firstModels,
  },
  'threat-and-control': {
    title: 'Add a threat and a control',
    why: 'So you see how a threat goes from exposed to mitigated.',
    href: firstModels,
  },
  'org-unit-types': {
    title: 'Define your OU types',
    why: 'Your own words for the parts of your organization, such as Department and Team.',
    href: '/settings/org-units',
  },
  'org-units': {
    title: 'Build your OU tree',
    why: 'People get access through their department or team.',
    href: '/settings/org-units',
  },
  portfolio: {
    title: 'Add the rest of your portfolio',
    why: 'Controls and requirement sets set on a product count for every system below it.',
    href: '/settings/portfolio',
  },
  settings: {
    title: 'Choose sign-off and approval settings',
    why: 'Decide who signs a threat model, and whether you use Risk Assessments.',
    href: '/settings/organization',
  },
  email: {
    title: 'Set up email',
    why: 'Precogly then sends invitations for you. Without it, you copy the links.',
    href: '/settings/organization',
  },
  people: {
    title: 'Invite your team, including a second Admin',
    why: 'With two Admins, nobody is locked out when one leaves.',
    href: '/settings/people',
  },
})

/** For Admins, who share one list. They tick the steps, nothing ticks by itself. */
export function SetupChecklistCard() {
  const { isAdmin, organization } = useWorkspace()
  const { data: checklist } = useSetupChecklist(isAdmin)
  const { data: items = [] } = usePortfolioItems()
  const updateChecklist = useUpdateSetupChecklist()

  if (!isAdmin || !checklist || checklist.hidden) return null

  const firstItem = items.find((item) => item.parent !== null)
  const steps = stepsFor(
    firstItem ? `/portfolio/${firstItem.id}/threat-models` : '/settings/portfolio'
  )
  const doneCount = checklist.steps.filter((step) => step.done).length
  const update = (change: Parameters<typeof updateChecklist.mutate>[0]) =>
    updateChecklist.mutate(change, { onError: (error) => toast.error(errorMessage(error)) })

  const hide = () => {
    update({ hidden: true })
    toast('Setup guide hidden. Bring it back from the menu under your name.')
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between">
          <div>
            <CardTitle>Set up {organization?.name ?? 'your organization'}</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              {doneCount} of {checklist.steps.length} done · tick each step yourself, in any order
            </p>
          </div>
          <Button variant="ghost" size="sm" disabled={updateChecklist.isPending} onClick={hide}>
            Hide
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <ol className="space-y-2">
          {checklist.steps.map(({ id, done }) => {
            const { title, why, href } = steps[id]
            return (
              <li key={id} className="flex items-center gap-3">
                <Checkbox
                  aria-label={title}
                  checked={done}
                  disabled={updateChecklist.isPending}
                  onCheckedChange={(checked) => update({ step: id, done: checked === true })}
                />
                <div className="flex-1 text-sm">
                  <span className={done ? 'text-muted-foreground line-through' : 'font-medium'}>
                    {title}
                  </span>{' '}
                  <span className="text-muted-foreground">{why}</span>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link to={href} aria-label={`Open: ${title}`}>
                    Open
                  </Link>
                </Button>
              </li>
            )
          })}
        </ol>
      </CardContent>
    </Card>
  )
}
