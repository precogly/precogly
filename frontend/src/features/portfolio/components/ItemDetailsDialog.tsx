import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { BusinessObjectivesSection } from '@/features/portfolio/components/BusinessObjectivesSection'
import { ItemLibraries } from '@/features/portfolio/components/ItemLibraries'
import { isWebAddress, ownerLabel } from '@/features/portfolio/lib/item-display'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { ExternalReferences } from '@/features/references/components/ExternalReferences'

export function ItemDetailsDialog({ item }: { item: PortfolioItem }) {
  const { t } = useTranslation(['portfolio', 'common'])
  const { isAdmin } = useWorkspace()
  const canEdit = [item.myLevels?.threatModels, item.myLevels?.riskAssessments].some(
    (level) => level === 'write' || level === 'approve'
  )

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">{t('common:details')}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{item.name}</DialogTitle>
          <DialogDescription>{t('itemDetailsDialog.detailsOfThisItem')}</DialogDescription>
        </DialogHeader>
        <dl className="space-y-3 text-sm">
          <Detail label={t('common:description')}>
            {item.description && <p className="whitespace-pre-wrap">{item.description}</p>}
          </Detail>
          <Detail label={t('common:owner')}>{ownerLabel(item)}</Detail>
          <Detail label={t('itemDetailsDialog.dataHandled')}>{item.dataHandled?.join(', ')}</Detail>
          <Detail label={t('itemDetailsDialog.classification')}>{item.dataClassification}</Detail>
          <Detail label={t('itemDetailsDialog.certifications')}>
            {item.certifications?.length > 0 && (
              <ul>
                {item.certifications.map((certification, index) => (
                  <li key={index}>
                    {certification.expiry
                      ? t('itemDetailsDialog.certificationExpires', {
                          standard: certification.standard,
                          expiry: certification.expiry,
                        })
                      : certification.standard}
                  </li>
                ))}
              </ul>
            )}
          </Detail>
          <Detail label={t('itemDetailsDialog.links')}>
            {item.links?.length > 0 && (
              <ul>
                {item.links.map((link, index) => (
                  <li key={index} className="break-all">
                    {isWebAddress(link.url) ? (
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                      >
                        {link.label || link.url}
                      </a>
                    ) : (
                      link.label || link.url
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Detail>
        </dl>
        <ExternalReferences subject={{ portfolioItem: item.id }} canEdit={isAdmin} />
        <BusinessObjectivesSection item={item} canEdit={canEdit} />
        <ItemLibraries item={item} />
        {isAdmin && (
          <Button variant="outline" asChild>
            <Link to="/settings/portfolio">{t('itemDetailsDialog.editInSettings')}</Link>
          </Button>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children || '-'}</dd>
    </div>
  )
}
