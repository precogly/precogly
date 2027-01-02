/** The fields only the edit form has. */

import { useTranslation } from 'react-i18next'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useItemPeople } from '@/features/portfolio/api/portfolio'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import type { ItemForm, OwnerChoice } from '@/features/organization/lib/item-form'
import { CertificationsInput } from './CertificationsInput'
import { ChoiceField, NONE } from './ChoiceField'
import { LinksInput } from './LinksInput'
import { TextField } from './TextField'

const TYPED = 'typed'

function ownerFromValue(value: string): OwnerChoice {
  if (value === NONE) return { kind: 'none' }
  if (value === TYPED) return { kind: 'typed' }
  return { kind: 'person', id: Number(value) }
}

export function PortfolioDetailsFields({
  item,
  form,
  onChange,
}: {
  item: PortfolioItem
  form: ItemForm
  onChange: (changes: Partial<ItemForm>) => void
}) {
  const { t } = useTranslation(['organization', 'common'])
  const { data: reachingPeople = [] } = useItemPeople(item.id)
  // The current owner stays listed even if they can no longer reach the item.
  const ownerMissing =
    item.ownerPerson && !reachingPeople.some((person) => person.id === item.owner)
  const people = ownerMissing ? [...reachingPeople, item.ownerPerson!] : reachingPeople
  const ownerValue =
    form.owner.kind === 'person' ? String(form.owner.id) : form.owner.kind === 'typed' ? TYPED : NONE

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="item-description">{t('common:description')}</Label>
        <Textarea
          id="item-description"
          value={form.description}
          onChange={(event) => onChange({ description: event.target.value })}
        />
      </div>
      <ChoiceField
        label={t('common:owner')}
        value={ownerValue}
        choices={[
          { value: NONE, label: t('portfolioDetailsFields.noOwner') },
          { value: TYPED, label: t('portfolioDetailsFields.typeAName') },
          ...people.map((person) => ({
            value: String(person.id),
            label: person.name || person.email,
          })),
        ]}
        onChange={(value) => onChange({ owner: ownerFromValue(value) })}
      />
      {form.owner.kind === 'typed' && (
        <TextField
          label={t('portfolioDetailsFields.ownerName')}
          value={form.ownerName}
          maxLength={255}
          onChange={(event) => onChange({ ownerName: event.target.value })}
        />
      )}
      <TextField
        label={t('portfolioDetailsFields.dataHandled')}
        hint={t('portfolioDetailsFields.separateWordsWithCommas')}
        value={form.dataHandled}
        onChange={(event) => onChange({ dataHandled: event.target.value })}
      />
      <TextField
        label={t('portfolioDetailsFields.dataClassification')}
        value={form.dataClassification}
        maxLength={100}
        onChange={(event) => onChange({ dataClassification: event.target.value })}
      />
      <CertificationsInput
        certifications={form.certifications}
        onChange={(certifications) => onChange({ certifications })}
      />
      <LinksInput links={form.links} onChange={(links) => onChange({ links })} />
    </>
  )
}
