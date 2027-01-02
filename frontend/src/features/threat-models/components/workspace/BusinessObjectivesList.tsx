/** The objectives that apply to the model. They belong to the portfolio item. */

import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useBusinessObjectives } from '@/features/threat-models/api/threat-models'
import { BUSINESS_OBJECTIVE_CRITICALITIES } from '@/types/domain'
import type { ThreatModel } from '@/features/threat-models/types/core'

export function BusinessObjectivesList({ threatModel }: { threatModel: ThreatModel }) {
  const { t } = useTranslation('threat-models')
  const { data: objectives = [] } = useBusinessObjectives(threatModel.id)

  return (
    <div className="space-y-2">
      {objectives.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('businessObjectivesList.noBusinessObjectives')}</p>
      ) : (
        <ul className="space-y-2">
          {objectives.map((objective) => (
            <li key={objective.id} className="text-sm">
              <span className="font-medium">{objective.name}</span>
              <span className="text-xs text-muted-foreground">
                {objective.criticality &&
                  ` · ${BUSINESS_OBJECTIVE_CRITICALITIES.find((option) => option.value === objective.criticality)?.label}`}
                {objective.portfolioItem !== threatModel.portfolioItem && ` · ${t('businessObjectivesList.from', { name: objective.itemName })}`}
              </span>
              {objective.description && (
                <p className="text-xs text-muted-foreground">{objective.description}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        <Trans t={t} i18nKey="businessObjectivesList.businessObjectivesAreEditedInThe" values={{ portfolioItemName: threatModel.portfolioItemName }} components={{ link: <Link to={`/portfolio/${threatModel.portfolioItem}/overview`} className="underline" /> }} />
      </p>
    </div>
  )
}
