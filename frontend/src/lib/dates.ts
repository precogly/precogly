/** A date with no time, or midnight UTC, which is how a chosen date is stored. */
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}(T00:00(:00(\.0+)?)?(Z|\+00:00))?$/

/**
 * The time zone to format a value in. A chosen date is read in UTC so it keeps
 * its day everywhere; a moment is read in the reader's own zone.
 */
export function displayTimeZone(value: string): 'UTC' | undefined {
  return DATE_ONLY.test(value) ? 'UTC' : undefined
}
