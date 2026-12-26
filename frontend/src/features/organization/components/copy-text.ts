import { toast } from 'sonner'

/** False when the browser refuses, as it does on plain http away from localhost. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Link copied')
    return true
  } catch {
    toast.error('Could not copy. Select the link and copy it.')
    return false
  }
}
