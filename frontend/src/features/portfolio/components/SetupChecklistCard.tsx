import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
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
    title: i18n.t('portfolio:setupChecklistCard.chooseYourComponentsRequirementsAnd'),
    why: i18n.t('portfolio:setupChecklistCard.componentsSuggestThreatsAndControls'),
    href: '/libraries',
  },
  'portfolio-types': {
    title: i18n.t('portfolio:setupChecklistCard.defineYourPortfolioTypes'),
    why: i18n.t('portfolio:setupChecklistCard.yourOwnWordsForWhatYou'),
    href: '/settings/portfolio',
  },
  'first-item': {
    title: i18n.t('portfolio:setupChecklistCard.addAProductOrSystem'),
    why: i18n.t('portfolio:setupChecklistCard.everyThreatModelBelongsToOne'),
    href: '/settings/portfolio',
  },
  'first-diagram': {
    title: i18n.t('portfolio:setupChecklistCard.drawItsFirstThreatModel'),
    why: i18n.t('portfolio:setupChecklistCard.threatsAttachToThePartsOf'),
    href: firstModels,
  },
  'threat-and-control': {
    title: i18n.t('portfolio:setupChecklistCard.addAThreatAndAControl'),
    why: i18n.t('portfolio:setupChecklistCard.soYouSeeHowAThreat'),
    href: firstModels,
  },
  'org-unit-types': {
    title: i18n.t('portfolio:setupChecklistCard.defineYourOuTypes'),
    why: i18n.t('portfolio:setupChecklistCard.yourOwnWordsForTheParts'),
    href: '/settings/org-units',
  },
  'org-units': {
    title: i18n.t('portfolio:setupChecklistCard.buildYourOuTree'),
    why: i18n.t('portfolio:setupChecklistCard.peopleGetAccessThroughTheir'),
    href: '/settings/org-units',
  },
  portfolio: {
    title: i18n.t('portfolio:setupChecklistCard.addTheRestOfYourPortfolio'),
    why: i18n.t('portfolio:setupChecklistCard.controlsAndRequirementSetsSetOn'),
    href: '/settings/portfolio',
  },
  settings: {
    title: i18n.t('portfolio:setupChecklistCard.chooseSignOffAndApprovalSettings'),
    why: i18n.t('portfolio:setupChecklistCard.decideWhoSignsAThreatModel'),
    href: '/settings/organization',
  },
  email: {
    title: i18n.t('portfolio:setupChecklistCard.setUpEmail'),
    why: i18n.t('portfolio:setupChecklistCard.precoglyThenSendsInvitationsForYou'),
    href: '/settings/organization',
  },
  people: {
    title: i18n.t('portfolio:setupChecklistCard.inviteYourTeamIncludingASecond'),
    why: i18n.t('portfolio:setupChecklistCard.withTwoAdminsNobodyIsLocked'),
    href: '/settings/people',
  },
})

/** For Admins, who share one list. They tick the steps, nothing ticks by itself. */
export function SetupChecklistCard() {
  const { t } = useTranslation('portfolio')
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
    toast(t('setupChecklistCard.setupGuideHiddenBringItBack'))
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between">
          <div>
            <CardTitle>{t('setupChecklistCard.setUp', { name: organization?.name ?? t('setupChecklistCard.yourOrganization') })}</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              {t('setupChecklistCard.ofDoneTickEachStepYourself', { doneCount, count: checklist.steps.length })}
            </p>
          </div>
          <Button variant="ghost" size="sm" disabled={updateChecklist.isPending} onClick={hide}>
            {t('setupChecklistCard.hide')}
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
                  <Link to={href} aria-label={t('setupChecklistCard.open', { title })}>
                    {t('setupChecklistCard.openButton')}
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
