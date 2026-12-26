// Runtime validation coverage for: DrawingHub API client behavior
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getDrawingFile,
  getHealth,
  getProjectDrawingVersions,
  login,
  loginWithGoogle,
  registerProjectUser,
  setupAccountProject,
  updateProjectDrawingVersion,
  uploadProjectDrawing,
} from './api'

describe('DrawingHub API client', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns the API health response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'healthy', database: 'DrawHub' }),
    }))

    await expect(getHealth()).resolves.toEqual({
      status: 'healthy',
      database: 'DrawHub',
    })
  })

  it('posts email and password for login', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        accessToken: 'token',
        refreshToken: 'refresh',
        expiresAtUtc: '2026-12-24T00:00:00Z',
        user: {
          userId: '10000000-0000-0000-0000-000000000001',
          displayName: 'Demo User',
          email: 'demo.user@example.com',
          isActive: true,
        },
      }),
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('sessionStorage', {
      getItem: vi.fn(() => null),
    })

    await login('demo.user@example.com', 'demo')

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/auth/login'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'demo.user@example.com', password: 'demo' }),
      }),
    )
  })

  it('registers an account without requiring a project id', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ userId: 'user-id', projectId: null, name: 'New User', email: 'new@example.com', accessToken: 'user-token' }),
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('sessionStorage', { getItem: vi.fn(() => null) })

    await registerProjectUser({ name: 'New User', email: 'new@example.com', password: 'password' })

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/auth/register'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ name: 'New User', email: 'new@example.com', password: 'password' }),
      }),
    )
  })

  it('sends Google ID tokens to the API for verification', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        accessToken: 'user-token',
        refreshToken: 'user-token',
        expiresAtUtc: '2026-12-24T00:00:00Z',
        user: {
          userId: 'user-id',
          displayName: 'New User',
          email: 'new@example.com',
          isActive: true,
          projectId: null,
        },
      }),
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('sessionStorage', { getItem: vi.fn(() => null) })

    await loginWithGoogle('google-id-token')

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/auth/google'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ idToken: 'google-id-token' }),
      }),
    )
  })

  it('sets up a project using the signed-in project-less account session', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        projectId: 'project-id',
        projectCode: 'DH-001',
        name: 'Project One',
        status: 'Active',
        accessToken: 'project-token',
        user: {
          userId: 'user-id',
          displayName: 'New User',
          email: 'new@example.com',
          isActive: true,
          projectId: 'project-id',
        },
      }),
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('sessionStorage', { getItem: vi.fn(() => 'user-token') })
    const payload = {
      name: 'Project One',
      contactPersonName: 'New User',
      contactEmail: 'new@example.com',
    }

    await setupAccountProject(payload)

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/auth/setup-project'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(payload),
        headers: expect.objectContaining({ Authorization: 'Bearer user-token' }),
      }),
    )
  })

  it('sends drawing bytes instead of a filename-only JSON request', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ drawingId: 'drawing-id', fileType: 'PDF' }),
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('sessionStorage', { getItem: vi.fn(() => 'project-token') })
    const file = new File(['drawing data'], 'floor plan.pdf', { type: 'application/pdf' })

    await uploadProjectDrawing('drawing-id', file)

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/drawings/drawing-id/upload?fileName=floor%20plan.pdf'),
      expect.objectContaining({
        method: 'POST',
        body: file,
        headers: expect.objectContaining({
          'Content-Type': 'application/octet-stream',
          Authorization: 'Bearer project-token',
        }),
      }),
    )
  })

  it('loads revision history and supports making an older revision current', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [{ drawingVersionId: 'version-id', revision: 'R0', isCurrent: false }] }),
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('sessionStorage', { getItem: vi.fn(() => 'project-token') })

    await expect(getProjectDrawingVersions('drawing-id')).resolves.toEqual({
      items: [{ drawingVersionId: 'version-id', revision: 'R0', isCurrent: false }],
    })
    await updateProjectDrawingVersion('drawing-id', 'version-id', { isCurrent: true })

    expect(fetchMock).toHaveBeenNthCalledWith(2,
      expect.stringContaining('/drawings/drawing-id/versions/version-id'),
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ isCurrent: true }),
      }),
    )
  })

  it('uploads a replacement file to the selected revision without creating a new revision', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ drawingId: 'drawing-id', revision: 'R0', fileType: 'PDF' }),
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('sessionStorage', { getItem: vi.fn(() => 'project-token') })
    const file = new File(['updated drawing'], 'revised plan.pdf', { type: 'application/pdf' })

    await uploadProjectDrawing('drawing-id', file, 'version-id')

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/drawings/drawing-id/versions/version-id/upload?fileName=revised%20plan.pdf'),
      expect.objectContaining({ method: 'POST', body: file }),
    )
  })

  it('rejects drawing files larger than 50 MB in the browser', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('sessionStorage', { getItem: vi.fn(() => 'project-token') })
    const file = new File([], 'large.dwg')
    Object.defineProperty(file, 'size', { value: 50 * 1024 * 1024 + 1 })

    expect(() => uploadProjectDrawing('drawing-id', file)).toThrow(
      'FILE_TOO_LARGE: Drawing files must be 50 MB or smaller.',
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('loads preview bytes through the authenticated API without requiring Blob CORS', async () => {
    const bytes = new Uint8Array([37, 80, 68, 70]).buffer
    const fetchMock = vi.fn()
      .mockResolvedValue({ ok: true, arrayBuffer: async () => bytes })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('sessionStorage', { getItem: vi.fn(() => 'project-token') })
    const signal = new AbortController().signal

    await expect(getDrawingFile('drawing-id', signal)).resolves.toBe(bytes)
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/drawings/drawing-id/download?content=true'),
      expect.objectContaining({
        signal,
        headers: expect.objectContaining({
          Accept: 'application/octet-stream',
          Authorization: 'Bearer project-token',
        }),
      }),
    )
  })

  it('reports an unavailable file instead of returning a preview', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValue({ ok: false, status: 404, json: async () => ({
        code: 'DRAWING_FILE_NOT_FOUND', title: 'Upload the original file again.',
      }) }))
    vi.stubGlobal('sessionStorage', { getItem: vi.fn(() => null) })

    await expect(getDrawingFile('drawing-id')).rejects.toThrow('DRAWING_FILE_NOT_FOUND: Upload the original file again.')
  })
})
