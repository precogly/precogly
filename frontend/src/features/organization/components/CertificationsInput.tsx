import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Certification } from '@/features/portfolio/types/portfolio'

export function CertificationsInput({
  certifications,
  onChange,
}: {
  certifications: Certification[]
  onChange: (certifications: Certification[]) => void
}) {
  const change = (index: number, changes: Partial<Certification>) =>
    onChange(
      certifications.map((certification, position) =>
        position === index ? { ...certification, ...changes } : certification
      )
    )

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium mb-2">Certifications</legend>
      {certifications.map((certification, index) => (
        <div key={index} className="flex gap-2">
          <Input
            aria-label={`Certification ${index + 1} standard`}
            placeholder="Standard"
            value={certification.standard}
            onChange={(event) => change(index, { standard: event.target.value })}
          />
          <Input
            type="date"
            aria-label={`Certification ${index + 1} expiry`}
            className="w-44"
            value={certification.expiry ?? ''}
            onChange={(event) => change(index, { expiry: event.target.value })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove certification ${index + 1}`}
            onClick={() => onChange(certifications.filter((_, position) => position !== index))}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onChange([...certifications, { standard: '', expiry: '' }])}
      >
        <Plus className="mr-1 h-4 w-4" />
        Certification
      </Button>
    </fieldset>
  )
}
