/**
 * What CycloneDX and the `precogly:` registry have no place for. A server
 * keeps or ignores these; only the guest editor reads them.
 */

export const GUEST_SESSION_PROPERTY = 'precogly-guest:session'
export const GUEST_NEXT_CONTROL_NUMBER_PROPERTY = 'precogly-guest:next-control-number'
export const GUEST_CONTROL_NUMBER_PROPERTY = 'precogly-guest:control-number'
/** All control functions; `category` holds the first one. */
export const GUEST_CONTROL_FUNCTIONS_PROPERTY = 'precogly-guest:control-functions'
export const GUEST_CONTROL_NATURE_PROPERTY = 'precogly-guest:control-nature'
/** A v0.5 risk score that said more than the level. */
export const GUEST_RISK_SCORE_PROPERTY = 'precogly-guest:v05-risk-score'
