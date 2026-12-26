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

async function fetchApi(path: string, init?: RequestInit): Promise<Response> {
  const token = sessionStorage.getItem('drawinghub-token')
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(typeof init?.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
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

  return response
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetchApi(path, init)
  return response.json() as Promise<T>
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
  projectId: string | null
}

export interface CurrentProject {
  projectId: string
  projectCode: string
  name: string
  description: string | null
  city: string | null
  status: string
}

export function getCurrentProject() {
  return request<CurrentProject>('/projects/current')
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

export function uploadProjectDrawing(drawingId: string, file: File) {
  if (file.size > 50 * 1024 * 1024)
    throw new Error('FILE_TOO_LARGE: Drawing files must be 50 MB or smaller.')
  return request<{ drawingId: string; drawingFilePath: string; fileType: string }>(`/drawings/${drawingId}/upload?fileName=${encodeURIComponent(file.name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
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
  projectId?: string
  name: string
  email: string
  phoneNumber?: string
  password: string
}) {
  return request<{ userId: string; projectId: string | null; name: string; email: string; accessToken: string }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function loginWithGoogle(idToken: string) {
  return request<{
    accessToken: string
    refreshToken: string
    expiresAtUtc: string
    user: SignedInUser
  }>('/auth/google', {
    method: 'POST',
    body: JSON.stringify({ idToken }),
  })
}

export function setupAccountProject(payload: {
  name: string
  projectCode?: string
  description?: string
  city?: string
  contactPersonName: string
  contactEmail: string
  contactPhone?: string
}) {
  return request<{
    projectId: string
    projectCode: string
    name: string
    status: string
    accessToken: string
    user: SignedInUser
  }>('/auth/setup-project', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function downloadProjectDrawing(drawingId: string, signal?: AbortSignal) {
  return request<{ downloadUrl: string; expiresAtUtc: string }>(`/drawings/${drawingId}/download`, { signal })
}

export async function getDrawingFile(drawingId: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetchApi(`/drawings/${drawingId}/download?content=true`, {
    signal,
    headers: { Accept: 'application/octet-stream' },
  })
  return response.arrayBuffer()
}

export function login(email: string, password: string) {
  return request<{ accessToken: string; refreshToken: string; expiresAtUtc: string; user: SignedInUser }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}
