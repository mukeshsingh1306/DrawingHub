import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export interface HealthResponse {
  status: 'healthy' | 'degraded' | 'unconfigured';
  database: string;
  sqlErrorNumber?: number | null;
}

export interface SignedInUser {
  userId: string;
  displayName: string;
  email: string;
  isActive: boolean;
  projectId: string | null;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  expiresAtUtc: string;
  user: SignedInUser;
}

export interface ProjectSummary {
  projectId: string;
  projectCode: string;
  name: string;
  description: string | null;
  status: string;
  updatedAtUtc?: string;
  city?: string | null;
}

export interface Project {
  projectId: string;
  projectCode: string;
  name: string;
  description: string | null;
  addressLine1?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  status: string;
  contactPersonName: string;
  contactEmail: string;
  contactPhone: string;
}

export interface Drawing {
  drawingId: string;
  projectId: string;
  drawingNumber: string;
  title: string;
  description?: string;
  discipline?: string;
  building?: string;
  block?: string;
  zone?: string;
  package?: string;
  projectPhase?: string;
  scale?: string;
  sheetSize?: string;
  units?: string;
  level?: string;
  floorLevel?: string;
  tower?: string;
  revision?: string;
  drawingDate?: string;
  drawingFilePath?: string | null;
  fileName?: string | null;
  fileType?: string | null;
  fileSize?: number | null;
  uploadedBy?: string | null;
  uploadedAt?: string;
  updatedAt?: string;
}

export interface DrawingVersion {
  drawingVersionId: string;
  revision: string;
  title: string;
  description?: string | null;
  level?: string | null;
  floorLevel?: string | null;
  tower?: string | null;
  drawingDate?: string | null;
  drawingFilePath?: string | null;
  fileName?: string | null;
  fileType?: string | null;
  fileSize?: number | null;
  isCurrent: boolean;
  uploadedAt?: string;
  updatedAt?: string;
}

export interface Dashboard {
  projectId: string;
  totalDrawings: number;
  totalStorageBytes?: number;
  recentUploads: unknown[];
}

const ACCESS_TOKEN_KEY = 'drawinghub.accessToken';
const REFRESH_TOKEN_KEY = 'drawinghub.refreshToken';
const USER_KEY = 'drawinghub.user';
const PROJECT_KEY = 'drawinghub.projectId';

const defaultApiUrl =
  Platform.OS === 'android'
    ? 'http://10.0.2.2:7071/api'
    : 'http://127.0.0.1:7071/api';

export const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? defaultApiUrl;

let inMemoryAccessToken: string | null = null;

async function getSecure(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function setSecure(key: string, value: string | null) {
  if (Platform.OS === 'web') {
    try {
      value ? globalThis.localStorage?.setItem(key, value) : globalThis.localStorage?.removeItem(key);
    } catch {
      // The session remains in memory for the current web process.
    }
    return;
  }
  try {
    value ? await SecureStore.setItemAsync(key, value) : await SecureStore.deleteItemAsync(key);
  } catch {
    // Native secure storage failure must not expose credentials in logs.
  }
}

export async function getStoredSession(): Promise<{ user: SignedInUser | null; projectId: string | null }> {
  const [userJson, projectId] = await Promise.all([
    getSecure(USER_KEY),
    getSecure(PROJECT_KEY),
  ]);
  inMemoryAccessToken = await getSecure(ACCESS_TOKEN_KEY);
  let user: SignedInUser | null = null;
  if (userJson) {
    try {
      user = JSON.parse(userJson) as SignedInUser;
    } catch {
      user = null;
    }
  }
  return { user, projectId };
}

export async function clearSession() {
  inMemoryAccessToken = null;
  await Promise.all([
    setSecure(ACCESS_TOKEN_KEY, null),
    setSecure(REFRESH_TOKEN_KEY, null),
    setSecure(USER_KEY, null),
    setSecure(PROJECT_KEY, null),
  ]);
}

export async function setStoredProject(projectId: string) {
  await setSecure(PROJECT_KEY, projectId);
}

export async function getHealth(): Promise<HealthResponse> {
  const response = await fetch(`${apiUrl}/health`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`DrawApi returned ${response.status}`);
  return response.json() as Promise<HealthResponse>;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!inMemoryAccessToken) {
    inMemoryAccessToken = await getSecure(ACCESS_TOKEN_KEY);
  }
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(typeof init?.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
      ...(inMemoryAccessToken ? { Authorization: `Bearer ${inMemoryAccessToken}` } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let code = `HTTP_${response.status}`;
    let message =
      response.status === 401
        ? 'Your session has expired. Sign in again.'
        : response.status === 403
          ? 'You do not have permission to access this project.'
          : response.status >= 500
            ? 'The service is temporarily unavailable.'
            : 'The request could not be completed.';
    try {
      const body = await response.json() as { code?: string; title?: string; message?: string };
      code = body.code ?? code;
      message = body.title ?? body.message ?? message;
    } catch {
      // Keep the HTTP fallback.
    }
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

export async function login(email: string, password: string): Promise<LoginResponse> {
  const result = await request<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  inMemoryAccessToken = result.accessToken;
  await Promise.all([
    setSecure(ACCESS_TOKEN_KEY, result.accessToken),
    setSecure(REFRESH_TOKEN_KEY, result.refreshToken),
    setSecure(USER_KEY, JSON.stringify(result.user)),
  ]);
  return result;
}

export async function loginWithGoogle(idToken: string): Promise<LoginResponse> {
  const result = await request<LoginResponse>('/auth/google', {
    method: 'POST',
    body: JSON.stringify({ idToken }),
  });
  inMemoryAccessToken = result.accessToken;
  await Promise.all([
    setSecure(ACCESS_TOKEN_KEY, result.accessToken),
    setSecure(REFRESH_TOKEN_KEY, result.refreshToken),
    setSecure(USER_KEY, JSON.stringify(result.user)),
  ]);
  return result;
}

export async function registerAccount(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<SignedInUser> {
  const result = await request<{
    userId: string;
    projectId: string | null;
    name: string;
    email: string;
    accessToken: string;
  }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const user: SignedInUser = {
    userId: result.userId,
    displayName: result.name,
    email: result.email,
    isActive: true,
    projectId: result.projectId,
  };
  inMemoryAccessToken = result.accessToken;
  await Promise.all([
    setSecure(ACCESS_TOKEN_KEY, result.accessToken),
    setSecure(REFRESH_TOKEN_KEY, null),
    setSecure(USER_KEY, JSON.stringify(user)),
  ]);
  return user;
}

export interface ProjectRegistration {
  name: string;
  projectCode?: string;
  city?: string;
  contactPersonName: string;
  contactEmail: string;
  contactPhone: string;
  password: string;
}

export async function registerProject(payload: ProjectRegistration): Promise<SignedInUser> {
  const project = await request<{ projectId: string }>('/projects', {
    method: 'POST',
    body: JSON.stringify({
      name: payload.name,
      projectCode: payload.projectCode,
      city: payload.city,
      contactPersonName: payload.contactPersonName,
      contactEmail: payload.contactEmail,
      contactPhone: payload.contactPhone,
    }),
  });
  const result = await request<{ userId: string; accessToken: string }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      projectId: project.projectId,
      name: payload.contactPersonName,
      email: payload.contactEmail,
      phoneNumber: payload.contactPhone,
      password: payload.password,
    }),
  });
  const user: SignedInUser = {
    userId: result.userId,
    displayName: payload.contactPersonName,
    email: payload.contactEmail,
    isActive: true,
    projectId: project.projectId,
  };
  inMemoryAccessToken = result.accessToken;
  await Promise.all([
    setSecure(ACCESS_TOKEN_KEY, result.accessToken),
    setSecure(USER_KEY, JSON.stringify(user)),
  ]);
  return user;
}

export async function setupAccountProject(payload: {
  name: string;
  projectCode?: string;
  city?: string;
  contactPersonName: string;
  contactEmail: string;
  contactPhone?: string;
}) {
  const result = await request<{
    projectId: string;
    accessToken: string;
    user: SignedInUser;
  }>('/auth/setup-project', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  inMemoryAccessToken = result.accessToken;
  await Promise.all([
    setSecure(ACCESS_TOKEN_KEY, result.accessToken),
    setSecure(PROJECT_KEY, result.projectId),
    setSecure(USER_KEY, JSON.stringify(result.user)),
  ]);
  return result;
}

export async function logout() {
  try {
    await request<{ loggedOut: boolean }>('/v1/auth/logout', { method: 'POST' });
  } finally {
    await clearSession();
  }
}

export function getProjects() {
  return request<{ items: ProjectSummary[] }>('/v1/projects');
}

export function getCurrentProject() {
  return request<ProjectSummary>('/projects/current');
}

export function getProjectDashboard() {
  return request<{
    projectId: string;
    totalDrawings: number;
    totalStorageBytes?: number;
    recentUploads: unknown[];
    drawingsByLevel: Array<{ level: string; count: number }>;
    drawingsByTower: Array<{ tower: string; count: number }>;
    drawingsByFileType: Array<{ fileType: string; count: number }>;
  }>('/dashboard');
}

export function getProjectDrawings() {
  return request<{ items: Drawing[] }>('/drawings?pageSize=100');
}

export function getProjectDrawing(drawingId: string) {
  return request<Drawing>(`/drawings/${drawingId}`);
}

export function getProjectDrawingVersions(drawingId: string) {
  return request<{ items: DrawingVersion[] }>(`/drawings/${drawingId}/versions`);
}

export function createProjectDrawing(payload: {
  drawingNumber: string;
  title: string;
  description?: string;
  level?: string;
  floorLevel?: string;
  tower?: string;
  drawingDate?: string;
  drawingFilePath: string;
  fileName?: string;
  fileSize?: number;
}) {
  return request<{ drawingId: string; projectId: string }>('/drawings', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateProjectDrawing(drawingId: string, payload: object) {
  return request<{ drawingId: string; updated: boolean }>(`/drawings/${drawingId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function updateProjectDrawingVersion(drawingId: string, versionId: string, payload: object) {
  return request<{ drawingId: string; versionId: string; updated: boolean }>(`/drawings/${drawingId}/versions/${versionId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteProjectDrawing(drawingId: string) {
  return request<{ drawingId: string; deleted: boolean }>(`/drawings/${drawingId}`, { method: 'DELETE' });
}

export function downloadProjectDrawing(drawingId: string, versionId?: string) {
  const query = versionId ? `?revisionId=${encodeURIComponent(versionId)}` : '';
  return request<{ downloadUrl: string; expiresAtUtc: string }>(`/drawings/${drawingId}/download${query}`);
}

export async function uploadProjectDrawing(drawingId: string, fileName: string, uri: string, versionId?: string) {
  const fileResponse = await fetch(uri);
  if (!fileResponse.ok) throw new Error('Unable to read the selected drawing file.');
  const file = await fileResponse.blob();
  if (file.size > 50 * 1024 * 1024)
    throw new Error('Drawing files must be 50 MB or smaller.');
  const path = versionId
    ? `/drawings/${drawingId}/versions/${versionId}/upload`
    : `/drawings/${drawingId}/upload`;
  return request<{ drawingId: string; revision?: string; drawingFilePath: string; fileType: string }>(`${path}?fileName=${encodeURIComponent(fileName)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
  });
}
