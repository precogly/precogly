/**
 * The threat model page's URLs, one per sub-screen, so reload keeps the screen
 * and a link opens it.
 */

export const THREAT_MODEL_TABS = ['overview', 'threat-analysis', 'reports'] as const
export type ThreatModelTab = (typeof THREAT_MODEL_TABS)[number]

/** The views of the Threat Analysis tab: `/threat-analysis/components` and so on. */
export const THREAT_ANALYSIS_VIEWS = ['components', 'use-cases', 'table'] as const

export type AnalysisLinkSelection = { threat: string } | { component: number } | null

export type ModelRoute =
  | { redirect: string }
  | { page: 'overview' | 'reports' }
  | { page: 'threat-analysis'; view: string | undefined; selection: AnalysisLinkSelection }
  | { page: 'version'; version: number | 'review' }

/** What the `:tab?/:view?` part of the URL names. */
export function readModelRoute(tab: string | undefined, view: string | undefined): ModelRoute {
  if (tab === 'overview' || tab === 'reports') {
    return view ? { redirect: tab } : { page: tab }
  }
  if (tab === 'threat-analysis') {
    return (THREAT_ANALYSIS_VIEWS as readonly string[]).includes(view ?? '')
      ? { page: 'threat-analysis', view, selection: null }
      : { redirect: 'threat-analysis/components' }
  }
  // Links to share: /threats/T7 and /components/318.
  if (tab === 'threats' && view) {
    return { page: 'threat-analysis', view: undefined, selection: { threat: view } }
  }
  if (tab === 'components' && Number(view) > 0) {
    return { page: 'threat-analysis', view: 'components', selection: { component: Number(view) } }
  }
  if (tab === 'versions') {
    if (view === 'review') return { page: 'version', version: 'review' }
    if (Number.isInteger(Number(view)) && Number(view) > 0) {
      return { page: 'version', version: Number(view) }
    }
  }
  return { redirect: 'overview' }
}
