import { useTranslation } from 'react-i18next'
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
  const { t } = useTranslation('organization')
  const change = (index: number, changes: Partial<Certification>) =>
    onChange(
      certifications.map((certification, position) =>
        position === index ? { ...certification, ...changes } : certification
      )
    )

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium mb-2">{t('certificationsInput.certifications')}</legend>
      {certifications.map((certification, index) => (
        <div key={index} className="flex gap-2">
          <Input
            aria-label={t('certificationsInput.certificationStandard', { index: index + 1 })}
            placeholder={t('certificationsInput.standard')}
            value={certification.standard}
            onChange={(event) => change(index, { standard: event.target.value })}
          />
          <Input
            type="date"
            aria-label={t('certificationsInput.certificationExpiry', { index: index + 1 })}
            className="w-44"
            value={certification.expiry ?? ''}
            onChange={(event) => change(index, { expiry: event.target.value })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('certificationsInput.removeCertification', { index: index + 1 })}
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
        {t('certificationsInput.certification')}
      </Button>
    </fieldset>
  )
}
