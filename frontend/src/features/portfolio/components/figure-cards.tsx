import { percentage } from '@/features/portfolio/lib/figures'
import type { Figures, RequirementFigures } from '@/features/portfolio/types/figures'
import { FigureCard } from './FigureCard'

interface FigureCardProps {
  figures: Figures
  to?: string
}

export function ThreatsCard({ figures: { threats }, to, note }: FigureCardProps & { note?: string }) {
  return (
    <FigureCard
      title="Threats mitigated"
      to={to}
      value={threats ? `${threats.mitigated} / ${threats.total}` : '-'}
      detail={
        threats &&
        [`${threats.setAside} set aside (${threats.setAsideHigh} High)`, note]
          .filter(Boolean)
          .join(' · ')
      }
    />
  )
}

export function ControlsCard({ figures: { controls }, to }: FigureCardProps) {
  return (
    <FigureCard
      title="Controls verified"
      to={to}
      value={controls ? percentage(controls.verified, controls.total) : '-'}
      detail={
        controls &&
        `${controls.verified} / ${controls.total} · ${controls.failing} failing · ${controls.notChecked} not checked`
      }
    />
  )
}

export function RequirementsCard({
  figures: { requirements },
  to,
  frameworkCount,
}: FigureCardProps & { frameworkCount?: number }) {
  return (
    <FigureCard
      title="Requirements met"
      to={to}
      value={requirements ? percentage(requirements.met, requirements.total) : '-'}
      detail={requirements && requirementsDetail(requirements, frameworkCount)}
    />
  )
}

/** The Portfolio says how many requirement sets; an item says what is missing. */
function requirementsDetail(requirements: RequirementFigures, frameworkCount?: number) {
  if (frameworkCount) {
    return `across ${frameworkCount} ${frameworkCount === 1 ? 'requirement set' : 'requirement sets'}`
  }
  return `${requirements.met} / ${requirements.total} · ${requirements.failing} failing · ${requirements.noControl} no control · ${requirements.notChecked} not checked`
}
