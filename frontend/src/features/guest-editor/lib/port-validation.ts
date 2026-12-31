export const PORT_RANGE_ERROR = 'Port must be a whole number between 0 and 65535.'

export interface PortParseResult {
  port: number | undefined
  error: string | null
}

/** Parse the guest Port field; out-of-range or non-integer input is rejected. */
export function parsePortInput(raw: string): PortParseResult {
  const value = raw.trim()
  if (value === '') return { port: undefined, error: null }
  if (!/^\d+$/.test(value)) return { port: undefined, error: PORT_RANGE_ERROR }
  const port = Number.parseInt(value, 10)
  if (!Number.isSafeInteger(port) || port > 65535) return { port: undefined, error: PORT_RANGE_ERROR }
  return { port, error: null }
}
