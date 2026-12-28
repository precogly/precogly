import { ConfirmDialog } from './ConfirmDialog'
import { ListState } from './ListState'

/** Deletes an item or an OU: says what goes, and asks for its name. */
export function DeleteNodeDialog({
  name,
  lines,
  previewError,
  isPending,
  error,
  onConfirm,
  onClose,
}: {
  name: string
  /** What goes with it. Undefined while loading. */
  lines: string[] | undefined
  previewError: unknown
  isPending: boolean
  error: unknown
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <ConfirmDialog
      title={`Delete ${name}?`}
      description={
        lines?.length ? "This can't be undone. It also affects:" : "This can't be undone."
      }
      confirmLabel="Delete"
      nameToType={name}
      isPending={isPending || !lines}
      error={error}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      {!lines ? (
        <ListState error={previewError} />
      ) : (
        lines.length > 0 && (
          <ul className="ml-4 max-h-60 list-disc space-y-1 overflow-y-auto text-sm">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )
      )}
    </ConfirmDialog>
  )
}
