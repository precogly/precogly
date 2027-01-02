import { request, type APIRequestContext } from '@playwright/test'

import { ACCOUNTS, API_URL, createModelWithDiagram, itemNamed, listAll, ok, PASSWORD } from './helpers'
import { AWS_SAMPLE } from './sample-models'

/**
 * What the signed-in specs expect to find, made through the app's own API: two
 * teams with a system each, the three small packs, and a few risks.
 */

type Named = { id: number; name: string }

/** The three packs in libraries/packs, which only the development stack offers. */
const PACKS = ['stride-taxonomy', 'demo-asvs', 'demo-aws']

export async function fillSharedOrganization(api: APIRequestContext): Promise<void> {
  const post = async <T = Named>(url: string, data: object) => ok<T>(await api.post(url, { data }))
  const [root] = await listAll<Named>(api, '/api/org-units/')
  // The first Admin only reads risks. The specs have them approve one.
  const memberships = await listAll<{ id: number; person: { email: string } }>(
    api,
    '/api/memberships/',
  )
  const own = memberships.find((row) => row.person.email === ACCOUNTS.admin)!
  await ok(
    await api.patch(`/api/memberships/${own.id}/`, { data: { riskAssessmentsLevel: 'approve' } }),
  )
  const engineering = await post('/api/org-units/', { name: 'Engineering', parent: root.id })
  const webTeam = await post('/api/org-units/', { name: 'Web team', parent: engineering.id })
  const platformTeam = await post('/api/org-units/', {
    name: 'Platform team',
    parent: engineering.id,
  })

  const product = await itemNamed(api, 'Online services')
  await ok(
    await api.patch(`/api/portfolio-items/${product}/`, {
      data: { owningOrgUnit: engineering.id },
    }),
  )
  const types = await listAll<Named>(api, '/api/portfolio-item-types/')
  const system = types.find((type) => type.name === 'System')!
  const addSystem = (name: string, owningOrgUnit: number) =>
    post('/api/portfolio-items/', { name, parent: product, type: system.id, owningOrgUnit })
  const webApp = await addSystem('Web app', webTeam.id)
  await addSystem('Tenant platform', platformTeam.id)

  await joinAsEngineer(api, webTeam.id)

  for (const slug of PACKS) await post('/api/packs/import_single/', { slug })
  const packs = await listAll<Named & { slug: string }>(api, '/api/packs/')
  const frameworks = await listAll<Named>(api, '/api/frameworks/')
  for (const slug of ['demo-aws', 'stride-taxonomy']) {
    await post('/api/item-packs/', {
      portfolioItem: product,
      libraryPack: packs.find((pack) => pack.slug === slug)!.id,
    })
  }
  await post('/api/item-frameworks/', {
    portfolioItem: product,
    framework: frameworks.find((framework) => /ASVS/.test(framework.name))!.id,
  })
  await post('/api/controls/', {
    portfolioItem: product,
    name: 'TLS/SSL Encryption',
    status: 'implemented',
  })
  await createModelWithDiagram(api, AWS_SAMPLE.itemName, AWS_SAMPLE.modelName)
  await createModelWithDiagram(api, 'Tenant platform', 'Tenant isolation')
  await addRisks(post, webApp.id)
}

/** The analyst: an engineer in one team, who reaches only its items. */
async function joinAsEngineer(api: APIRequestContext, orgUnit: number): Promise<void> {
  const { invitation } = await ok<{ invitation: { link: string } }>(
    await api.post('/api/memberships/', {
      data: {
        email: ACCOUNTS.analyst,
        orgUnit,
        threatModelsLevel: 'write',
        riskAssessmentsLevel: 'invisible',
        verificationsLevel: 'write',
      },
    }),
  )
  const token = decodeURIComponent(invitation.link.split('/invite/')[1])
  const visitor = await request.newContext({ baseURL: API_URL })
  await ok(
    await visitor.post('/api/auth/registration/', {
      data: {
        email: ACCOUNTS.analyst,
        password1: PASSWORD,
        password2: PASSWORD,
        invitation: token,
      },
    }),
  )
  await visitor.dispose()
}

async function addRisks(
  post: (url: string, data: object) => Promise<Named>,
  portfolioItem: number,
): Promise<void> {
  await post('/api/risks/', {
    portfolioItem,
    name: 'Customer orders become public',
    statement: 'Someone without an account reads customer orders through the API.',
    inherentLikelihood: 4,
    inherentImpact: 4,
  })
  const outage = await post('/api/risks/', {
    portfolioItem,
    name: 'An AWS region outage stops orders',
    statement: 'The region fails, so nobody can order until it is back.',
    inherentLikelihood: 2,
    inherentImpact: 4,
    ownerName: 'Head of Operations',
  })
  await post('/api/risk-responses/', {
    risk: outage.id,
    strategy: 'accept',
    description: 'A second region costs more than a day of orders.',
  })
}
