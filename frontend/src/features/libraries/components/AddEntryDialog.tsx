import { useState } from 'react'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { ComponentEntryForm } from './ComponentEntryForm'
import { CountermeasureEntryForm } from './CountermeasureEntryForm'
import { RequirementEntryForm } from './RequirementEntryForm'
import { ThreatEntryForm } from './ThreatEntryForm'

const FORMS = {
  components: { label: 'Component', Form: ComponentEntryForm },
  threats: { label: 'Threat', Form: ThreatEntryForm },
  countermeasures: { label: 'Control', Form: CountermeasureEntryForm },
  requirements: { label: 'Requirement', Form: RequirementEntryForm },
}

export function AddEntryDialog({ onClose }: { onClose: () => void }) {
  const { organization } = useWorkspace()
  const [type, setType] = useState<keyof typeof FORMS>('components')
  const { Form } = FORMS[type]

  return (
    <Form
      title={`Add to ${organization?.name}'s library`}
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
