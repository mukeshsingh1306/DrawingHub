// Runtime validation coverage for: DrawingHub API client behavior
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getHealth, login } from './api'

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
      expect.stringContaining('/v1/auth/login'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'demo.user@example.com', password: 'demo' }),
      }),
    )
  })
})
