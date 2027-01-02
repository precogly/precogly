import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { copyText } from './copy-text'

/** A link to send by hand, shown so it can also be selected. */
export function LinkField({ label, link }: { label: string; link: string }) {
  const { t } = useTranslation('organization')
  const id = useId()
  return (
    <div className="space-y-2 min-w-0">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input id={id} value={link} readOnly onFocus={(event) => event.target.select()} />
        <Button type="button" variant="outline" onClick={() => copyText(link)}>
          <Copy className="mr-1 h-4 w-4" />
          {t('linkField.copy')}
        </Button>
      </div>
    </div>
  )
}
