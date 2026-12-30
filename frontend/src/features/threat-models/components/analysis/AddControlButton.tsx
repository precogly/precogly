import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Threat } from '../../types/threat'
import { AddControlToThreatDialog } from './AddControlToThreatDialog'

/** "+ Control". It goes in the header above the controls, so that a long list
 *  can't push it out of sight. */
export function AddControlButton({ threat, small = false }: { threat: Threat; small?: boolean }) {
  const { t } = useTranslation(['threat-models', 'common'])
  const [adding, setAdding] = useState(false)
  return (
    <>
      <Button variant="outline" size="sm" className={cn(small && 'h-7 gap-1 text-xs')} onClick={() => setAdding(true)}>
        <Plus className={small ? 'h-3 w-3' : 'mr-1 h-4 w-4'} />
        {t('common:control')}
      </Button>
      {adding && <AddControlToThreatDialog threat={threat} onClose={() => setAdding(false)} />}
    </>
  )
}
