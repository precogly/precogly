/** Which Precogly this is, for the files it writes. */

import i18n from '@/i18n'

const REPOSITORY = 'https://github.com/precogly/precogly'

/** From package.json (vite.config.ts). */
const VERSION: string = import.meta.env.VITE_PRECOGLY_VERSION ?? 'unknown'
/** Read when the image is built (frontend/Dockerfile). Unknown while developing. */
const COMMIT: string = import.meta.env.VITE_PRECOGLY_COMMIT ?? ''

export function toolComponent(name: string) {
  return {
    type: 'application',
    name,
    version: VERSION,
    ...(COMMIT && {
      externalReferences: [{ type: 'vcs', url: `${REPOSITORY}/commit/${COMMIT}` }],
    }),
  }
}

/** " (made by Precogly 0.5.0)" for a file one of our versions wrote, else "". */
export function madeByWords(document: { metadata?: unknown }): string {
  const metadata = document.metadata as { tools?: { components?: unknown } } | undefined
  const tools = metadata?.tools?.components
  if (!Array.isArray(tools)) return ''
  const tool = tools.find(
    (entry) => typeof entry?.name === 'string' && entry.name.startsWith('Precogly')
  )
  if (typeof tool?.version !== 'string') return ''
  return ` ${i18n.t('common:precoglyVersion.madeBy', { version: tool.version })}`
}
