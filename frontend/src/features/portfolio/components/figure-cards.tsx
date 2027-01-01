import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { percentage } from '@/features/portfolio/lib/figures'
import type { Figures, RequirementFigures } from '@/features/portfolio/types/figures'
import { FigureCard } from './FigureCard'

interface FigureCardProps {
  figures: Figures
  to?: string
}

export function ThreatsCard({ figures: { threats }, to, note }: FigureCardProps & { note?: string }) {
  const { t } = useTranslation('portfolio')
  return (
    <FigureCard
      title={t('threatsCard.threatsMitigated')}
      to={to}
      value={threats ? `${threats.mitigated} / ${threats.total}` : '-'}
      detail={
        threats &&
        [t('threatsCard.setAsideHigh', { setAside: threats.setAside, setAsideHigh: threats.setAsideHigh }), note]
          .filter(Boolean)
          .join(' · ')
      }
    />
  )
}

export function ControlsCard({ figures: { controls }, to }: FigureCardProps) {
  const { t } = useTranslation('portfolio')
  return (
    <FigureCard
      title={t('controlsCard.controlsVerified')}
      to={to}
      value={controls ? percentage(controls.verified, controls.total) : '-'}
      detail={
        controls &&
        t('controlsCard.verifiedOfTotal', {
          verified: controls.verified,
          total: controls.total,
          failing: controls.failing,
          notChecked: controls.notChecked,
        })
      }
    />
  )
}

export function RequirementsCard({
  figures: { requirements },
  to,
  frameworkCount,
}: FigureCardProps & { frameworkCount?: number }) {
  const { t } = useTranslation('portfolio')
  return (
    <FigureCard
      title={t('requirementsCard.requirementsMet')}
      to={to}
      value={requirements ? percentage(requirements.met, requirements.total) : '-'}
      detail={requirements && requirementsDetail(requirements, frameworkCount)}
    />
  )
}

/** The Portfolio says how many requirement sets; an item says what is missing. */
function requirementsDetail(requirements: RequirementFigures, frameworkCount?: number) {
  if (frameworkCount) {
    return i18n.t('portfolio:figureCards.acrossRequirementSets', { count: frameworkCount })
  }
  return i18n.t('portfolio:figureCards.failingNoControlNotChecked', { met: requirements.met, total: requirements.total, failing: requirements.failing, noControl: requirements.noControl, notChecked: requirements.notChecked })
}
