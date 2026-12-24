import type { Drawing } from './api';

export type DateField = 'drawingDate' | 'uploadedAt' | 'updatedAt';
export type FacetKey = 'level' | 'fileType' | 'tower' | 'floorLevel' | 'revision';

export const facetLabels: Record<FacetKey, string> = {
  level: 'Level',
  fileType: 'File type',
  tower: 'Tower',
  floorLevel: 'Floor',
  revision: 'Revision',
};

export const dateFieldLabels: Record<DateField, string> = {
  drawingDate: 'Drawing date',
  uploadedAt: 'Upload date',
  updatedAt: 'Update date',
};

export const emptyFilters = {
  query: '', level: '', fileType: '', tower: '', floorLevel: '', revision: '',
  dateField: 'drawingDate' as DateField, from: '', to: '',
};

export type DrawingFilters = typeof emptyFilters;

export function facetOptions(drawings: Drawing[], key: FacetKey) {
  return [...new Set(drawings.map((drawing) => drawing[key]).filter((value): value is string => !!value))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export function activeFilterCount(filters: DrawingFilters) {
  const facets = (Object.keys(facetLabels) as FacetKey[]).filter((key) => filters[key]).length;
  return facets + (filters.from || filters.to ? 1 : 0);
}

export function filterDrawings(drawings: Drawing[], filters: DrawingFilters) {
  const term = filters.query.trim().toLowerCase();
  return drawings.filter((drawing) => {
    const fields = [drawing.drawingNumber, drawing.title, drawing.fileName, drawing.level,
      drawing.floorLevel, drawing.tower, drawing.revision, drawing.fileType];
    if (term && !fields.some((value) => value?.toLowerCase().includes(term))) return false;
    for (const key of Object.keys(facetLabels) as FacetKey[]) {
      if (filters[key] && drawing[key] !== filters[key]) return false;
    }
    if (!filters.from && !filters.to) return true;
    const date = drawing[filters.dateField]?.slice(0, 10);
    return !!date && (!filters.from || date >= filters.from) && (!filters.to || date <= filters.to);
  });
}
