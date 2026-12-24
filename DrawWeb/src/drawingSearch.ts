import type { Drawing } from './api'

export const emptyFilters = {
  query: '', level: '', fileType: '', tower: '', floorLevel: '', revision: '',
  dateField: 'drawingDate', from: '', to: '',
}

export function filterDrawings(drawings: Drawing[], filters: typeof emptyFilters) {
  const term = filters.query.trim().toLowerCase()
  return drawings.filter(drawing => {
    const fields = [drawing.drawingNumber, drawing.title, drawing.fileName, drawing.level,
      drawing.floorLevel, drawing.tower, drawing.revision, drawing.fileType]
    if (term && !fields.some(value => value?.toLowerCase().includes(term))) return false
    for (const key of ['level', 'fileType', 'tower', 'floorLevel', 'revision'] as const) {
      if (filters[key] && drawing[key] !== filters[key]) return false
    }
    if (!filters.from && !filters.to) return true
    const date = (filters.dateField === 'uploadedAt' ? drawing.uploadedAt
      : filters.dateField === 'updatedAt' ? drawing.updatedAt : drawing.drawingDate)?.slice(0, 10)
    return !!date && (!filters.from || date >= filters.from) && (!filters.to || date <= filters.to)
  })
}
