import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { ComponentEntryForm } from './ComponentEntryForm'
import { CountermeasureEntryForm } from './CountermeasureEntryForm'
import { RequirementEntryForm } from './RequirementEntryForm'
import { ThreatEntryForm } from './ThreatEntryForm'

const FORMS = {
  components: { get label() { return i18n.t('libraries:forms.components') }, Form: ComponentEntryForm },
  threats: { get label() { return i18n.t('libraries:forms.threats') }, Form: ThreatEntryForm },
  countermeasures: { get label() { return i18n.t('libraries:forms.countermeasures') }, Form: CountermeasureEntryForm },
  requirements: { get label() { return i18n.t('libraries:forms.requirements') }, Form: RequirementEntryForm },
}

export function AddEntryDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('libraries')
  const { organization } = useWorkspace()
  const [type, setType] = useState<keyof typeof FORMS>('components')
  const { Form } = FORMS[type]

  return (
    <Form
      title={t('addEntryDialog.addToSLibrary', { name: organization?.name })}
      onClose={onClose}
      tabs={
        <Tabs value={type} onValueChange={(value) => setType(value as keyof typeof FORMS)}>
          <TabsList>
            {Object.entries(FORMS).map(([value, { label }]) => (
              <TabsTrigger key={value} value={value}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      }
    />
  )
}
