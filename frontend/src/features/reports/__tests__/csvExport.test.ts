import { describe, expect, it } from 'vitest'
import { csvCell, reportCsv } from '../lib/csv'
import { itemReportParts } from '../lib/item-report-parts'
import { modelReportParts } from '../lib/model-report-parts'
import type { ReportBlueprint, ReportFlow } from '../types/model-report'
import { itemReport, modelReport } from './report-fixtures'

/** Cells a spreadsheet would run as a formula. */
const formulaCells = (csv: string) => csv.match(/(^|,|\n)"[=+\-@]/g)

describe('report CSV', () => {
  it('quotes a cell and defuses a formula', () => {
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    for (const start of ['=', '+', '-', '@']) {
      expect(csvCell(`${start}1`)).toBe(`"'${start}1"`)
    }
  })

  it('leaves no formula in the threat model report', () => {
    const csv = reportCsv(modelReportParts(modelReport, 'full'))
    expect(formulaCells(csv)).toBeNull()
    expect(csv).toContain(`"'=HYPERLINK`)
    expect(csv).toContain(`"'@cmd"`)
  })

  it('leaves no formula in the item report', () => {
    const csv = reportCsv(itemReportParts(itemReport))
    expect(formulaCells(csv)).toBeNull()
    expect(csv).toContain(`"'@ruiz"`)
  })

  it('lists the reference images and the external references of a control', () => {
    const csv = reportCsv(modelReportParts(modelReport, 'technical'))
    expect(csv).toContain('Reference images as of Dec 26, 2026')
    expect(csv).toContain('"whiteboard.png","First sketch"')
    expect(csv).toContain('"grc CTL-7\nhttps://jira.example.com/1"')
  })

  it('asks nothing about the encryption of a flow that carries no data', () => {
    const flow = (name: string, type: string): ReportFlow => ({
      refId: name, name, type, source: 'Generator', destination: 'Server', bidirectional: false,
      protocols: [], port: null, encrypted: null, authentication: [], authorization: [],
      hasSensitiveData: false, data: [],
    })
    const blueprint: ReportBlueprint = {
      refId: 'blueprint', name: 'Main', description: '', modelTypes: [], scope: '', outOfScope: [],
      diagrams: [], zones: [], boundaries: [], components: [], dataAssets: [], assumptions: [], relatedModels: [],
      flows: [flow('Power', 'energy'), flow('Query', 'data')],
    }
    const csv = reportCsv(modelReportParts({ ...modelReport, blueprints: [blueprint] }, 'technical'))
    expect(csv).toMatch(/"Power","Energy flow",.*"Not applicable"/)
    expect(csv).toMatch(/"Query","Data flow",.*"","Not recorded"/)
  })

  it('labels the control status with the date the report was made', () => {
    const csv = reportCsv(modelReportParts(modelReport, 'full'))
    expect(csv).toContain('Verification as of Dec 26, 2026')
    expect(csv).toContain('"C3 TLS"')
  })

  it('leaves out the areas of the item report the person cannot see', () => {
    const titles = itemReportParts(itemReport).map((part) => part.title)
    expect(titles).not.toContain('Risks')
    expect(titles).not.toContain('Compliance')
  })
})
