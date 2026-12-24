export interface HealthResponse {
  status: 'healthy' | 'degraded' | 'unconfigured' | 'offline';
  database: string;
  sqlErrorNumber?: number | null;
}

const apiUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:7071/api';

export async function getHealth(): Promise<HealthResponse> {
  const response = await fetch(`${apiUrl}/health`, {
    headers: { Accept: 'application/json' },
  });

  return response.json().catch(() => ({
    status: 'offline',
    database: 'DrawHub',
  })) as Promise<HealthResponse>;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = sessionStorage.getItem('drawinghub-token')
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  })

  if (!response.ok) {
    let code = `HTTP_${response.status}`
    let message = `DrawApi returned ${response.status}`
    try {
      const body = await response.json() as { code?: string; title?: string; message?: string }
      code = body.code ?? code
      message = body.title ?? body.message ?? message
    } catch {
      // Keep the HTTP fallback for non-JSON responses.
    }
    throw new Error(`${code}: ${message}`)
  }

  return response.json() as Promise<T>
}

export interface ProjectSummary {
  projectId: string
  projectCode: string
  name: string
  description: string | null
  status: string
  updatedAtUtc: string
}

export interface Project extends ProjectSummary {
  addressLine1?: string
  city?: string
  state?: string
  postalCode?: string
  country?: string
  contactPersonName: string
  contactEmail: string
  contactPhone: string
}

export interface Drawing {
  drawingId: string
  projectId: string
  drawingNumber: string
  title: string
  description?: string
  discipline?: string
  building?: string
  block?: string
  zone?: string
  package?: string
  projectPhase?: string
  scale?: string
  sheetSize?: string
  units?: string
  level?: string
  floorLevel?: string
  tower?: string
  revision?: string
  drawingDate?: string
  drawingFilePath?: string | null
  fileName?: string | null
  fileType?: string | null
  fileSize?: number | null
  uploadedBy?: string | null
  uploadedAt?: string
  updatedAt?: string
}

export interface Dashboard {
  projectId: string
  totalDrawings: number
  recentUploads: unknown[]
}

export interface SignedInUser {
  userId: string
  displayName: string
  email: string
  isActive: boolean
  projectId?: string
}

export interface CurrentProject {
  projectId: string
  projectCode: string
  name: string
  description: string | null
  city: string | null
  status: string
}

export function getProjects() {
  return request<{ items: ProjectSummary[] }>('/v1/projects')
}

export function getProject(projectId: string) {
  return request<Project>(`/v1/projects/${projectId}`)
}

export function getCurrentProject() {
  return request<CurrentProject>('/projects/current')
}

export function getDrawings(projectId: string) {
  return request<{ items: Drawing[] }>(`/v1/projects/${projectId}/drawings`)
}

export function getProjectDrawings() {
  return request<{ items: Drawing[] }>('/drawings')
}

export function getProjectDrawing(drawingId: string) {
  return request<Drawing>(`/drawings/${drawingId}`)
}

export function getProjectDashboard() {
  return request<{
    projectId: string
    totalDrawings: number
    recentUploads: unknown[]
    drawingsByLevel: Array<{ level: string; count: number }>
    drawingsByTower: Array<{ tower: string; count: number }>
    drawingsByFileType: Array<{ fileType: string; count: number }>
  }>('/dashboard')
}

export function createProjectDrawing(payload: {
  drawingNumber: string
  title: string
  description?: string
  level?: string
  floorLevel?: string
  tower?: string
  revision?: string
  drawingDate?: string
  drawingFilePath: string
  fileName?: string
  fileSize?: number
}) {
  return request<{ drawingId: string; projectId: string }>('/drawings', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateProjectDrawing(drawingId: string, payload: Partial<{
  drawingNumber: string
  title: string
  description: string
  level: string
  floorLevel: string
  tower: string
  revision: string
  drawingDate: string
}>) {
  return request<{ drawingId: string; updated: boolean }>(`/drawings/${drawingId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export function deleteProjectDrawing(drawingId: string) {
  return request<{ drawingId: string; deleted: boolean }>(`/drawings/${drawingId}`, {
    method: 'DELETE',
  })
}

export function uploadProjectDrawing(drawingId: string, fileName: string, fileSize?: number) {
  return request<{ drawingId: string; drawingFilePath: string; fileType: string }>(`/drawings/${drawingId}/upload`, {
    method: 'POST',
    body: JSON.stringify({ fileName, fileSize }),
  })
}

export function createProject(payload: {
  name: string
  projectCode?: string
  description?: string
  city?: string
  contactPersonName?: string
  contactEmail?: string
  contactPhone?: string
}) {
  return request<{ projectId: string; projectCode: string; name: string; status: string }>('/projects', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function registerProjectUser(payload: {
  projectId: string
  name: string
  email: string
  phoneNumber?: string
  password: string
}) {
  return request<{ userId: string; projectId: string; name: string; email: string; accessToken: string }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function downloadProjectDrawing(drawingId: string) {
  return request<{ downloadUrl: string; expiresAtUtc: string }>(`/drawings/${drawingId}/download`)
}

export function createDrawing(projectId: string, payload: {
  drawingNumber: string
  title: string
  discipline?: string
  projectPhase?: string
  building?: string
  block?: string
  scale?: string
  sheetSize?: string
}) {
  return request<{ drawingId: string; projectId: string; created: boolean }>(`/v1/projects/${projectId}/drawings`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function getDrawing(projectId: string, drawingId: string) {
  return request<Drawing>(`/v1/projects/${projectId}/drawings/${drawingId}`)
}

export function getDashboard(projectId: string) {
  return request<Dashboard>(`/v1/projects/${projectId}/dashboard`)
}

export function login(email: string, password: string) {
  return request<{ accessToken: string; refreshToken: string; expiresAtUtc: string; user: SignedInUser }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}

export function registerProject(payload: {
  projectName: string
  projectCode: string
  contactPersonName: string
  contactEmail: string
  contactPhone: string
  city: string
}) {
  return request<{ projectId: string; projectCode: string; userId: string; status: string; verificationRequired: boolean }>('/v1/auth/register-project', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
