/** Tells the assessor and the approver where no threats could come from. */
export function WithoutThreatModel({ itemNames }: { itemNames: string[] }) {
  if (itemNames.length === 0) return null
  return (
    <p className="text-sm text-muted-foreground">
      No threat model, so no threats were considered: {itemNames.join(', ')}
    </p>
  )
}
