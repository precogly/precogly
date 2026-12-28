/** The portfolio item form's fields, and what of them is sent. */

import type {
  Certification,
  ItemCriticality,
  ItemLifecycleState,
  PortfolioItem,
  PortfolioItemInput,
  WebLink,
} from '@/features/portfolio/types/portfolio'
import { wordsFrom } from './tree-choices'

export type OwnerChoice = { kind: 'none' } | { kind: 'person'; id: number } | { kind: 'typed' }

export interface ItemForm {
  name: string
  type: number | null
  parent: number | null
  owningOrgUnit: number | null
  criticality: ItemCriticality | ''
  lifecycleState: ItemLifecycleState | ''
  version: string
  placedOnMarketOn: string
  supportEndsOn: string
  description: string
  owner: OwnerChoice
  ownerName: string
  dataHandled: string
  dataClassification: string
  certifications: Certification[]
  links: WebLink[]
}

export function itemFormFrom(item: PortfolioItem | undefined, rootId: number | null): ItemForm {
  let owner: OwnerChoice = { kind: 'none' }
  if (item?.owner) owner = { kind: 'person', id: item.owner }
  else if (item?.ownerName) owner = { kind: 'typed' }
  return {
    name: item?.name ?? '',
    type: item?.type ?? null,
    parent: item ? item.parent : rootId,
    owningOrgUnit: item?.owningOrgUnit ?? null,
    criticality: item?.criticality ?? '',
    lifecycleState: item?.lifecycleState ?? '',
    version: item?.version ?? '',
    placedOnMarketOn: item?.placedOnMarketOn ?? '',
    supportEndsOn: item?.supportEndsOn ?? '',
    description: item?.description ?? '',
    owner,
    ownerName: item?.ownerName ?? '',
    dataHandled: item?.dataHandled?.join(', ') ?? '',
    dataClassification: item?.dataClassification ?? '',
    certifications: item?.certifications ?? [],
    links: item?.links ?? [],
  }
}

/** In production, and later for an item that has them already. */
export function showsSupportDates(form: ItemForm, item?: PortfolioItem): boolean {
  return (
    form.lifecycleState === 'production' ||
    Boolean(item?.placedOnMarketOn || item?.supportEndsOn)
  )
}

function ownerFields(form: ItemForm): Pick<PortfolioItemInput, 'owner' | 'ownerName'> {
  if (form.owner.kind === 'person') return { owner: form.owner.id, ownerName: '' }
  const ownerName = form.owner.kind === 'typed' ? form.ownerName.trim() : ''
  return { owner: null, ownerName }
}

/** The fields to send. Without `item`, the form is adding one. */
export function itemInputFrom(form: ItemForm, item?: PortfolioItem): PortfolioItemInput {
  const basics: PortfolioItemInput = {
    name: form.name.trim(),
    criticality: form.criticality,
    lifecycleState: form.lifecycleState,
    ...(form.owningOrgUnit !== null && { owningOrgUnit: form.owningOrgUnit }),
  }
  const isRoot = item !== undefined && item.parent === null
  const place = isRoot
    ? {}
    : {
        type: form.type,
        parent: form.parent,
        version: form.version.trim(),
        ...(showsSupportDates(form, item) && {
          placedOnMarketOn: form.placedOnMarketOn || null,
          supportEndsOn: form.supportEndsOn || null,
        }),
      }
  if (!item) return { ...basics, ...place }

  const owner = ownerFields(form)
  // Sending an unchanged owner would refuse the save once they lost access.
  const ownerChanged = owner.owner !== item.owner || owner.ownerName !== item.ownerName
  return {
    ...basics,
    ...place,
    ...(ownerChanged && owner),
    description: form.description,
    dataHandled: wordsFrom(form.dataHandled),
    dataClassification: form.dataClassification.trim(),
    certifications: form.certifications
      .filter((certification) => certification.standard.trim())
      .map((certification) => ({
        ...certification,
        standard: certification.standard.trim(),
        expiry: certification.expiry || null,
      })),
    links: form.links
      .filter((link) => link.url.trim())
      .map((link) => ({ label: link.label?.trim() ?? '', url: link.url.trim() })),
  }
}
