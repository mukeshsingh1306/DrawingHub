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

export interface CurrentRevision {
  revisionId: string
  revisionCode: string
  status: string
  isCurrent: boolean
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
  currentRevision?: CurrentRevision | null
  hasNewerRevisionPending?: boolean
}

export interface Dashboard {
  projectId: string
  totalDrawings: number
  currentGfcDrawings: number
  newerRevisionPendingCount: number
  revisionsAwaitingReview: number
  revisionsAwaitingApproval: number
  recentUploads: unknown[]
  recentWorkflowEvents: unknown[]
  pendingActions: unknown[]
}

export interface ProjectMember {
  projectUserId: string
  userId: string
  displayName: string
  email: string
  role: string
  status: string
  canUpload: boolean
  canReview: boolean
  canApprove: boolean
  canReleaseGfc: boolean
  canDownload: boolean
}

export interface SignedInUser {
  userId: string
  displayName: string
  email: string
  isActive: boolean
}

export function getProjects() {
  return request<{ items: ProjectSummary[] }>('/v1/projects')
}

export function getProject(projectId: string) {
  return request<Project>(`/v1/projects/${projectId}`)
}

export function getProjectMembers(projectId: string) {
  return request<{ items: ProjectMember[] }>(`/v1/projects/${projectId}/members`)
}

export function getDrawings(projectId: string) {
  return request<{ items: Drawing[] }>(`/v1/projects/${projectId}/drawings`)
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
  return request<{ accessToken: string; refreshToken: string; expiresAtUtc: string; user: SignedInUser }>('/v1/auth/login', {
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
