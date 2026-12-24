import { clearAllRateLimits, clientIp, rateLimit, resetRateLimit } from '../rate-limit'

beforeEach(() => clearAllRateLimits())

describe('rateLimit', () => {
  it('allows exactly max attempts inside the window', () => {
    for (let i = 0; i < 3; i++) {
      expect(rateLimit('k', 3, 60_000).allowed).toBe(true)
    }
    expect(rateLimit('k', 3, 60_000).allowed).toBe(false)
  })

  it('reports seconds remaining when blocked', () => {
    rateLimit('k', 1, 60_000)
    const blocked = rateLimit('k', 1, 60_000)
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfter).toBeGreaterThan(0)
    expect(blocked.retryAfter).toBeLessThanOrEqual(60)
  })

  it('keeps separate budgets per key', () => {
    expect(rateLimit('a', 1, 60_000).allowed).toBe(true)
    expect(rateLimit('a', 1, 60_000).allowed).toBe(false)
    expect(rateLimit('b', 1, 60_000).allowed).toBe(true)
  })

  it('starts a fresh window once the old one expires', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-25T00:00:00Z'))
    try {
      expect(rateLimit('k', 1, 1_000).allowed).toBe(true)
      expect(rateLimit('k', 1, 1_000).allowed).toBe(false)
      jest.setSystemTime(new Date('2026-12-25T00:00:02Z'))
      expect(rateLimit('k', 1, 1_000).allowed).toBe(true)
    } finally {
      jest.useRealTimers()
    }
  })

  it('clears a key on reset, as a successful sign-in does', () => {
    rateLimit('k', 1, 60_000)
    expect(rateLimit('k', 1, 60_000).allowed).toBe(false)
    resetRateLimit('k')
    expect(rateLimit('k', 1, 60_000).allowed).toBe(true)
  })
})

describe('clientIp', () => {
  it('takes the first hop of x-forwarded-for', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.5, 10.0.0.1' }))).toBe('203.0.113.5')
  })

  it('falls back through the Cloudflare and nginx headers', () => {
    expect(clientIp(new Headers({ 'cf-connecting-ip': '203.0.113.7' }))).toBe('203.0.113.7')
    expect(clientIp(new Headers({ 'x-real-ip': '203.0.113.8' }))).toBe('203.0.113.8')
  })

  it('degrades to a shared bucket rather than no limit when no header is present', () => {
    expect(clientIp(new Headers())).toBe('unknown')
  })
})
