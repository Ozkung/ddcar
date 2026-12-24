/**
 * In-process fixed-window rate limiter.
 *
 * The deployment runs a single app container (see docker-compose), so a shared
 * store would buy nothing today. If the app is ever scaled horizontally this
 * must move to Redis or Postgres: per-instance counters let an attacker get N
 * times the budget.
 */

type Window = { count: number; resetAt: number }

const windows = new Map<string, Window>()
let lastSweep = Date.now()
const SWEEP_INTERVAL = 60_000

function sweep(now: number) {
  if (now - lastSweep < SWEEP_INTERVAL) return
  lastSweep = now
  for (const [key, window] of windows) {
    if (window.resetAt <= now) windows.delete(key)
  }
}

export type RateLimitResult = {
  allowed: boolean
  /** Seconds until the window resets; 0 when allowed. */
  retryAfter: number
}

/**
 * Counts one attempt against `key`. Returns allowed:false once `max` attempts
 * have been made inside `windowMs`.
 */
export function rateLimit(key: string, max: number, windowMs: number): RateLimitResult {
  const now = Date.now()
  sweep(now)

  const existing = windows.get(key)
  if (!existing || existing.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowMs })
    return { allowed: true, retryAfter: 0 }
  }

  existing.count += 1
  if (existing.count > max) {
    return { allowed: false, retryAfter: Math.ceil((existing.resetAt - now) / 1000) }
  }
  return { allowed: true, retryAfter: 0 }
}

/** Clears a key's window, e.g. after a successful sign-in. */
export function resetRateLimit(key: string): void {
  windows.delete(key)
}

/** Test seam. */
export function clearAllRateLimits(): void {
  windows.clear()
  lastSweep = Date.now()
}

/**
 * Best-effort client address. Behind the Cloudflare tunnel and nginx the real
 * address arrives in a forwarded header; fall back to a constant so a missing
 * header degrades to a shared bucket rather than to no limit at all.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0]!.trim()
  return headers.get('cf-connecting-ip')?.trim()
    || headers.get('x-real-ip')?.trim()
    || 'unknown'
}
