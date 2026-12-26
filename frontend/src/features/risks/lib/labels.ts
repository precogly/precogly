/** "data-protection-impact" reads "Data protection impact". */
export function wordLabel(value: string): string {
  const words = value.replaceAll('-', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function formatDay(value: string | null | undefined): string {
  if (!value) return ''
  // A date without a time is that day here, not midnight in UTC.
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value)
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function changedCount(count: number): string {
  return `${count} ${count === 1 ? 'risk' : 'risks'} changed since`
}
