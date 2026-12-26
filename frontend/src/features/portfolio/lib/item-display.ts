import {
  CRITICALITY_LABELS,
  type PortfolioItem,
} from '@/features/portfolio/types/portfolio'

export const itemTypeLabel = (item: Pick<PortfolioItem, 'typeName' | 'parent'>) =>
  item.typeName ?? (item.parent === null ? 'Organization' : '-')

export const criticalityLabel = (item: Pick<PortfolioItem, 'criticality'>) =>
  item.criticality ? CRITICALITY_LABELS[item.criticality] : '-'

export const ownerLabel = (item: PortfolioItem) =>
  item.ownerPerson?.name || item.ownerPerson?.email || item.ownerName || '-'

export const dataHandledLabel = (item: PortfolioItem) =>
  [item.dataHandled?.join(', '), item.dataClassification].filter(Boolean).join(' · ') || '-'

export const isWebAddress = (url: string) => /^https?:\/\//i.test(url)
