import { expect, it } from 'vitest'
import { emptyFilters, filterDrawings } from './drawingSearch'

const plan = {
  projectId: 'station', drawingId: 'plan', drawingNumber: 'A-101', title: 'Platform',
  tower: 'West', level: '01', floorLevel: '01', revision: 'R2', fileType: 'PDF', fileName: 'Layout.pdf',
  drawingDate: '2026-12-01', updatedAt: '2026-12-12T23:59:59',
}
const drawings = [plan, { ...plan, drawingId: 'other', tower: 'East', drawingDate: undefined }]

it('combines case-insensitive file search with project metadata filters', () => {
  const filters = { ...emptyFilters, query: ' LAYOUT ', tower: 'West', level: '01', revision: 'R2' }
  expect(filterDrawings(drawings, filters)).toEqual([plan])
  expect(filterDrawings(drawings, { ...filters, revision: 'R1' })).toEqual([])
})

it('includes both date boundaries and excludes undated drawings only for bounded searches', () => {
  expect(filterDrawings(drawings, emptyFilters)).toEqual(drawings)
  expect(filterDrawings(drawings, { ...emptyFilters, from: '2026-12-01', to: '2026-12-01' })).toEqual([plan])
  expect(filterDrawings(drawings, { ...emptyFilters, dateField: 'updatedAt', to: '2026-12-12' })).toEqual(drawings)
  expect(filterDrawings(drawings, { ...emptyFilters, from: '2026-12-02' })).toEqual([])
})
