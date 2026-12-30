import i18n from '@/i18n'
import { toast } from 'sonner'

/** False when the browser refuses, as it does on plain http away from localhost. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(i18n.t('organization:copyText.linkCopied'))
    return true
  } catch {
    toast.error(i18n.t('organization:copyText.couldNotCopySelectTheLink'))
    return false
  }
}
