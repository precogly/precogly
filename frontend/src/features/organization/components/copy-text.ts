import i18n from '@/i18n'
import { toast } from 'sonner'

/** False when the browser refuses, as it does on plain http away from localhost. */
export async function copyText(
  text: string,
  /** What to say, for something that isn't a link. */
  words?: { copied: string; failed: string }
): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(words?.copied ?? i18n.t('organization:copyText.linkCopied'))
    return true
  } catch {
    toast.error(words?.failed ?? i18n.t('organization:copyText.couldNotCopySelectTheLink'))
    return false
  }
}
