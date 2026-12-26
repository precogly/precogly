import { errorMessage } from '@/lib/error-message'

/** The server's own words for what it refused. */
export function FormError({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <p role="alert" className="p-3 text-sm text-destructive bg-destructive/10 rounded-md">
      {errorMessage(error)}
    </p>
  )
}
