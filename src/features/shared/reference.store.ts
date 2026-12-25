'use client'

import { getJson, invalidateQueries, useCached, type CachedResult } from '@/lib/query-store'

/**
 * Slow-moving lists that several forms used to fetch on every mount. A long
 * TTL is safe here: the tech roster and the parts catalogue change rarely, and
 * the stock mutations that do matter invalidate the stock key explicitly.
 */
export const REFERENCE_TTL_MS = 5 * 60_000

export type Tech = { id: string; name: string; role: string; roleCode: string }

/** GET /api/stock?available=true: catalogue rows with the derived availability. */
export type StockOption = {
  id: string
  name: string
  category: string
  unit: string
  quantity: number
  reserved: number
  availableQty: number
}

const TECHS_KEY = 'ref:techs'
const STOCK_KEY = 'ref:stock:available'

export function useTechs(): CachedResult<Tech[]> {
  return useCached<Tech[]>(TECHS_KEY, () => getJson('/api/users/techs'), REFERENCE_TTL_MS)
}

/** `enabled: false` defers the request (a form that only needs stock at a later step). */
export function useAvailableStock(enabled = true): CachedResult<StockOption[]> {
  return useCached<StockOption[]>(enabled ? STOCK_KEY : null, () => getJson('/api/stock?available=true'), REFERENCE_TTL_MS)
}

/** Call after anything that reserves, deducts, restores or adjusts stock. */
export function invalidateStock(): void {
  invalidateQueries(STOCK_KEY)
}

/** Call after creating, deactivating or re-roling a user. */
export function invalidateTechs(): void {
  invalidateQueries(TECHS_KEY)
}
