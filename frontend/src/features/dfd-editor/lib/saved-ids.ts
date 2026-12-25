// Database IDs that saving a diagram writes into its elements.
// `orgsystemId` is not here: the user picks that link, so a copy keeps it.
const SAVED_ID_KEYS = ['componentId', 'trustZoneId', 'dataflowId', 'trustBoundaryId']

/**
 * An element's data without its database IDs. A copy must not keep them, or
 * saving would update the original's row instead of creating a new one.
 */
export function withoutSavedIds<T extends object>(data: T): T {
  return Object.fromEntries(
    Object.entries(data).filter(([key]) => !SAVED_ID_KEYS.includes(key))
  ) as T
}
