/** "data-protection-impact" reads "Data protection impact". */
export function wordLabel(value: string): string {
  const words = value.replaceAll('-', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function changedCount(count: number): string {
  return `${count} ${count === 1 ? 'risk' : 'risks'} changed since`
}
