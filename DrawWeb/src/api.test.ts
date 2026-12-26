// Runtime validation coverage for: DrawingHub API client behavior
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getDrawingFile, getHealth, login, uploadProjectDrawing } from './api'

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
