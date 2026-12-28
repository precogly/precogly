import { ApiError } from '@/lib/api'
import type { AvailablePacksResponse, ImportFailureBody, SourcePackInfo } from '@/features/libraries/api/packs'
import type { LibraryPackListItem, PackLink } from '@/features/libraries/types/packs'
import type { UnifiedPack } from './unified-pack'
import { counted, joinWithAnd } from '../lib/pack-types'
import { groupByPack } from '../lib/versions'

/** The server's `error` text from a failed request, when it sent one. */
export function serverErrorMessage(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null
  const body = error.data as { error?: unknown } | undefined
  return typeof body?.error === 'string' ? body.error : null
}

/**
 * The catalog's list: every pack offered (bundled or catalog), then catalog
 * packs that are imported but no longer offered. Uploaded packs and the entries
 * added by hand are not part of the catalog.
 */
export function buildUnifiedPacks(
  sourcePacks: SourcePackInfo[] | undefined,
  databasePacks: LibraryPackListItem[] | undefined,
): UnifiedPack[] {
  const packs: UnifiedPack[] = []
  const seenSlugs = new Set<string>()

  for (const sourcePack of sourcePacks ?? []) {
    const sameVersion = databasePacks?.find(
      (candidate) => candidate.slug === sourcePack.slug && candidate.version === sourcePack.version,
    )
    packs.push({
      slug: sourcePack.slug,
      name: sourcePack.name,
      description: sourcePack.description,
      version: sourcePack.version,
      packType: sourcePack.packType,
      relativePath: sourcePack.relativePath,
      componentCount: sourcePack.componentCount,
      threatCount: sourcePack.threatCount,
      countermeasureCount: sourcePack.countermeasureCount ?? 0,
      taxonomyCount: sourcePack.taxonomyCount ?? 0,
      taxonomyEntryCount: sourcePack.taxonomyEntryCount ?? 0,
      frameworkCount: sourcePack.frameworkCount ?? 0,
      requirementCount: sourcePack.requirementCount ?? 0,
      templateCount: sourcePack.templateCount ?? 0,
      isInDatabase: sourcePack.isInDatabase,
      isImported: sourcePack.importedVersions.length > 0,
      importedVersions: sourcePack.importedVersions,
      isNewer: sourcePack.isNewer,
      databaseId: sameVersion?.id ?? null,
      dependsOn: sourcePack.dependsOn ?? [],
      linksTo: sourcePack.linksTo ?? [],
      source: sourcePack.source ?? 'bundled',
      isDemo: sourcePack.isDemo ?? false,
    })
    seenSlugs.add(sourcePack.slug)
  }

  const noLongerOffered = (databasePacks ?? []).filter(
    (pack) => pack.source === 'catalog' && !seenSlugs.has(pack.slug),
  )
  for (const group of groupByPack(noLongerOffered)) {
    const newest = group.versions[0]
    packs.push({
      slug: newest.slug,
      name: newest.name,
      description: newest.description,
      version: newest.version,
      packType: newest.packType,
      relativePath: '',
      componentCount: newest.contentSummary.components,
      threatCount: newest.contentSummary.threats,
      countermeasureCount: newest.contentSummary.countermeasures,
      taxonomyCount: newest.contentSummary.taxonomies,
      taxonomyEntryCount: newest.contentSummary.taxonomyEntries,
      frameworkCount: newest.contentSummary.frameworks,
      requirementCount: newest.contentSummary.requirements,
      templateCount: newest.contentSummary.templates,
      isInDatabase: true,
      isImported: true,
      importedVersions: group.versions.map((pack) => pack.version),
      isNewer: false,
      databaseId: newest.id,
      dependsOn: [],
      linksTo: [],
      isDemo: false,
    })
  }
  return packs
}

/** Ticked at the start: small, and what the threat form offers as one-click categories. */
const TICKED_AT_THE_START = 'stride-taxonomy'

/** The linked packs to tick when a choice opens. */
export function tickedAtTheStart(links: PackLink[]): string[] {
  return links
    .filter((link) => link.slug === TICKED_AT_THE_START && !link.isImported)
    .map((link) => link.slug)
}

/**
 * The taxonomies and requirement packs that a pack, or one it needs, links to
 * and that are offered. Each once.
 */
export function collectLinkedPacks(requestedPack: UnifiedPack, allPacks: UnifiedPack[]): PackLink[] {
  const packBySlug = new Map(allPacks.map((pack) => [pack.slug, pack]))
  const links = new Map<string, PackLink>()
  const seenSlugs = new Set<string>()
  const toVisit = [requestedPack]
  while (toVisit.length > 0) {
    const pack = toVisit.pop()!
    if (seenSlugs.has(pack.slug)) continue
    seenSlugs.add(pack.slug)
    for (const link of pack.linksTo) {
      if (link.packType !== '') links.set(link.slug, link)
    }
    for (const needed of pack.dependsOn) {
      const neededPack = packBySlug.get(needed.slug)
      if (neededPack) toVisit.push(neededPack)
    }
  }
  return [...links.values()].sort((first, second) => first.name.localeCompare(second.name))
}

export interface PacksToImport {
  /** Packs the server will import before the requested one, each after its own dependencies. */
  packs: UnifiedPack[]
  /** Dependencies that are not imported and not offered anywhere. */
  unavailableDependencies: string[]
}

/**
 * Every pack an import of `requestedPack` brings in, through every level of
 * dependencies, in the order the server imports them. Already imported packs
 * end a branch. Each slug is visited once, so a cycle cannot loop. The server
 * stays the authority on what it actually imports.
 */
export function collectPacksToImport(requestedPack: UnifiedPack, allPacks: UnifiedPack[]): PacksToImport {
  const packBySlug = new Map(allPacks.map((pack) => [pack.slug, pack]))
  const visitedSlugs = new Set<string>([requestedPack.slug])
  const packs: UnifiedPack[] = []
  const unavailableDependencies: string[] = []

  const visit = (pack: UnifiedPack) => {
    for (const dependency of pack.dependsOn) {
      if (visitedSlugs.has(dependency.slug)) continue
      visitedSlugs.add(dependency.slug)
      const dependencyPack = packBySlug.get(dependency.slug)
      if (!dependencyPack) {
        if (!dependency.isImported) unavailableDependencies.push(dependency.slug)
        continue
      }
      if (dependencyPack.isImported) continue
      visit(dependencyPack)
      packs.push(dependencyPack)
    }
  }
  visit(requestedPack)
  return { packs, unavailableDependencies }
}

/**
 * The import dialog's confirm button. `packCount` counts the requested pack
 * and the packs imported with it.
 */
export function importButtonLabel(pack: UnifiedPack, packCount: number): string {
  const dependencyCount = packCount - 1
  if (pack.isImported) {
    if (dependencyCount <= 0) return `Import ${pack.version}`
    return `Import ${pack.version} and ${dependencyCount} more pack${dependencyCount === 1 ? '' : 's'}`
  }
  return packCount > 1 ? `Import ${packCount} packs` : 'Import'
}

export type PackStatusFilter = 'all' | 'imported' | 'not-imported' | 'newer-version'

export const PACK_STATUS_LABELS: Record<PackStatusFilter, string> = {
  all: 'All statuses',
  imported: 'Imported',
  'not-imported': 'Not imported',
  'newer-version': 'Newer version',
}

export function matchesStatus(pack: UnifiedPack, status: PackStatusFilter): boolean {
  switch (status) {
    case 'imported':
      return pack.isImported
    case 'not-imported':
      return !pack.isImported
    case 'newer-version':
      return pack.isNewer
    default:
      return true
  }
}

/** Imported packs first, then by name, ignoring case. */
export function sortPacksForList(packs: UnifiedPack[]): UnifiedPack[] {
  return [...packs].sort((first, second) => {
    if (first.isImported !== second.isImported) return first.isImported ? -1 : 1
    return first.name.localeCompare(second.name, undefined, { sensitivity: 'base' })
  })
}

/**
 * True when at least one pack is imported and every imported pack is a bundled
 * one. A database-only pack has no source, so it makes this false.
 */
export function onlyBundledPacksImported(allPacks: UnifiedPack[]): boolean {
  const importedPacks = allPacks.filter((pack) => pack.isImported)
  return importedPacks.length > 0 && importedPacks.every((pack) => pack.source === 'bundled')
}

/** The full pack each bundled demo pack was cut from. */
const FULL_VERSION_SLUGS: Record<string, string> = {
  'demo-aws': 'aws',
  'demo-asvs': 'owasp-asvs',
}

/** The full version of a demo pack, when the list offers it. */
export function fullVersionOf(pack: UnifiedPack, allPacks: UnifiedPack[]): UnifiedPack | null {
  const fullSlug = FULL_VERSION_SLUGS[pack.slug]
  if (!fullSlug) return null
  return allPacks.find((candidate) => candidate.slug === fullSlug) ?? null
}

/**
 * A failed import body from a dependency or a download (it names
 * `failedDependency`, empty when the requested pack's own download failed).
 * A body without it is the requested pack's own validation result, which may
 * still list the dependencies imported before it: that one is the usual
 * warnings dialog with "Import anyway".
 */
export function isImportFailureBody(data: unknown): data is ImportFailureBody {
  return typeof data === 'object' && data !== null && 'failedDependency' in data
}

/** "Already imported: CWE, CAPEC" for the requested pack's own warnings dialog, or null. */
export function dependenciesImportedLine(data: unknown, allPacks: UnifiedPack[]): string | null {
  if (typeof data !== 'object' || data === null || !('dependenciesImported' in data)) return null
  const slugs = (data as { dependenciesImported?: unknown }).dependenciesImported
  if (!Array.isArray(slugs) || slugs.length === 0) return null
  const names = slugs.map((slug) => allPacks.find((pack) => pack.slug === slug)?.name ?? String(slug))
  return `Already imported: ${names.join(', ')}`
}

/**
 * The lines shown after a failed import: what was imported, what failed and
 * what was not imported. Pack names come from the list; the slug when the list
 * lacks the pack. A line is null when it has nothing to say.
 */
export function importFailureLines(
  body: ImportFailureBody,
  allPacks: UnifiedPack[],
): { imported: string | null; failed: string | null; notImported: string | null } {
  const nameOf = (slug: string) => allPacks.find((pack) => pack.slug === slug)?.name ?? slug
  const listOf = (slugs: string[] | undefined) => (slugs?.length ? slugs.map(nameOf).join(', ') : null)
  const imported = listOf(body.dependenciesImported)
  const notImported = listOf(body.notImported)
  return {
    imported: imported && `Imported: ${imported}`,
    failed: body.failedDependency ? `Failed: ${nameOf(body.failedDependency)}` : null,
    notImported: notImported && `Not imported: ${notImported}`,
  }
}

/**
 * True when a request got no usable answer: the network failed, or a gateway
 * (a killed worker gives 502 or 504) sent no JSON. The API client throws a
 * plain TypeError in both cases, since it cannot read the body; an ApiError
 * whose body is not an object counts too.
 */
export function isNoUsableResponse(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true
  return typeof error.data !== 'object' || error.data === null
}

export const NO_RESPONSE_MESSAGE =
  'The import did not finish. Some packs may have been imported. Reload to check.'

/** The catalog flags the list endpoint returns. Older servers omit them. */
export interface CatalogFlags {
  catalogEnabled?: boolean
  catalogAvailable?: boolean
}

/** "The pack library could not be reached": the catalog is on but the fetch failed. */
export function showCatalogUnreachableNotice(flags: CatalogFlags | undefined): boolean {
  return flags?.catalogEnabled === true && flags.catalogAvailable === false
}

/**
 * "You are using demo content": for those who can import, while every imported
 * pack is a bundled one and the full packs can actually be imported.
 */
export function showDemoContentNotice(
  flags: CatalogFlags | undefined,
  canImport: boolean,
  allPacks: UnifiedPack[],
): boolean {
  return (
    canImport &&
    flags?.catalogEnabled === true &&
    flags.catalogAvailable === true &&
    onlyBundledPacksImported(allPacks)
  )
}

/**
 * What importing a pack brings in, with counts, for the import dialog. Only
 * counts above zero are named, then one sentence on what the pack does.
 *
 *   AWS:  "41 components, 171 threats, 188 countermeasures and 9 diagram templates. The
 *          components go into the palette, and their threats are suggested when you use them."
 *   CRA:  "1 requirement set with 28 requirements. ..."
 *   CWE:  "1 taxonomy with 116 entries. Threats from other packs are tagged with them."
 */
export function packContentsSummary(pack: UnifiedPack): string {
  const parts: string[] = []
  if (pack.componentCount > 0) parts.push(counted(pack.componentCount, 'component'))
  if (pack.threatCount > 0) parts.push(counted(pack.threatCount, 'threat'))
  if (pack.countermeasureCount > 0) parts.push(counted(pack.countermeasureCount, 'countermeasure'))
  if (pack.frameworkCount > 0) {
    parts.push(`${counted(pack.frameworkCount, 'requirement set')} with ${counted(pack.requirementCount, 'requirement')}`)
  }
  if (pack.taxonomyCount > 0) {
    parts.push(
      `${counted(pack.taxonomyCount, 'taxonomy', 'taxonomies')} with ${counted(pack.taxonomyEntryCount, 'entry', 'entries')}`,
    )
  }
  if (pack.templateCount > 0) parts.push(counted(pack.templateCount, 'diagram template'))

  if (parts.length === 0) {
    return 'Use Preview to see what this pack contains.'
  }

  const contents = `${joinWithAnd(parts)}.`
  if (pack.threatCount > 0) {
    return pack.componentCount > 0
      ? `${contents} The components go into the palette, and their threats are suggested when you use them.`
      : `${contents} Its threats are suggested for matching components.`
  }
  if (pack.componentCount > 0) {
    return `${contents} The components go into the palette. This pack has no threats of its own.`
  }
  if (pack.frameworkCount > 0) {
    return `${contents} They apply to the items you set them on.`
  }
  if (pack.taxonomyCount > 0) {
    return `${contents} They become the categories of threats on the items you set it on.`
  }
  return contents
}

/** Where the catalog packs come from, as the list response names it. */
export interface CatalogSourceInfo {
  name: string
  release: string
  /** Empty for a self-hosted catalog. */
  releaseUrl: string
  /** Empty for a self-hosted catalog. */
  packsUrl: string
  onGitHub: boolean
}

export function catalogSourceInfo(response: AvailablePacksResponse | undefined): CatalogSourceInfo | null {
  if (!response?.catalogAvailable || !response.catalogSourceName) return null
  return {
    name: response.catalogSourceName,
    release: response.catalogRelease ?? '',
    releaseUrl: response.catalogReleaseUrl ?? '',
    packsUrl: response.catalogPacksUrl ?? '',
    onGitHub: Boolean(response.catalogReleaseUrl),
  }
}

/** The pack's folder at the listed release on GitHub, or empty when there is none. */
export function packSourceUrl(source: CatalogSourceInfo | null, relativePath: string): string {
  return source?.packsUrl && relativePath ? `${source.packsUrl}${relativePath}` : ''
}
