import type { UnifiedPack } from '../components/unified-pack'
import type { LibraryPackListItem } from '../types/packs'

/** A pack for tests; not imported, offered by the catalog, unless overridden. */
export function makePack(overrides: Partial<UnifiedPack>): UnifiedPack {
  const slug = overrides.slug ?? 'pack'
  return {
    slug,
    name: slug.toUpperCase(),
    description: '',
    version: '1.0.0',
    packType: 'full',
    tags: [],
    relativePath: `threat-libraries/${slug}`,
    componentCount: 0,
    threatCount: 0,
    countermeasureCount: 0,
    taxonomyCount: 0,
    taxonomyEntryCount: 0,
    frameworkCount: 0,
    requirementCount: 0,
    templateCount: 0,
    isInDatabase: false,
    isImported: false,
    importedVersions: [],
    isNewer: false,
    databaseId: null,
    dependsOn: [],
    source: 'catalog',
    isDemo: false,
    ...overrides,
  }
}

export function dependency(slug: string, isImported = false) {
  return { slug, name: slug.toUpperCase(), isImported }
}

/** One imported version, as the pack list sends it. */
export function makeVersion(overrides: Partial<LibraryPackListItem>): LibraryPackListItem {
  const slug = overrides.slug ?? 'pack'
  return {
    id: 1,
    slug,
    name: slug.toUpperCase(),
    description: '',
    version: '2026.01.01.1',
    source: 'catalog',
    packType: 'full',
    author: '',
    tags: [],
    createdAt: '2026-01-01T00:00:00Z',
    waitingFrameworks: [],
    itemsUsing: 0,
    isNewest: true,
    contentSummary: {
      components: 0,
      threats: 0,
      countermeasures: 0,
      templates: 0,
      taxonomies: 0,
      frameworks: 0,
    },
    asksWhereToApply: false,
    taxonomyVersions: [],
    ...overrides,
  }
}
