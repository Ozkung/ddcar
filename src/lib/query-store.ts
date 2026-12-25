'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { create } from 'zustand'

/**
 * A small read-through cache for GET endpoints, shared by every client
 * component in the tab.
 *
 * What it buys: a filter or page the user has already seen renders from memory
 * instead of a round-trip; two components asking for the same key at once make
 * one request; reference data (techs, stock) that every form fetched on mount
 * is fetched once per TTL. A mutation marks the keys it touched stale rather
 * than deleting them, so the old data stays on screen while the fresh copy
 * loads (stale-while-revalidate).
 *
 * What it does not do: live sync. Another user's change is invisible until the
 * TTL lapses, the key is invalidated, or the user refreshes. TTLs are therefore
 * short for operational data and long only for slow-moving reference lists.
 */

export type CacheEntry<T = unknown> = {
  data: T
  /** Epoch ms; 0 means "known stale, refetch on next read". */
  fetchedAt: number
}

type QueryState = {
  entries: Record<string, CacheEntry>
  setEntry: (key: string, data: unknown) => void
  /** Mark every key with this prefix stale, keeping its data visible. */
  invalidate: (prefix: string) => void
  clear: () => void
}

export const useQueryStore = create<QueryState>((set) => ({
  entries: {},
  setEntry: (key, data) =>
    set(s => ({ entries: { ...s.entries, [key]: { data, fetchedAt: Date.now() } } })),
  invalidate: (prefix) =>
    set(s => {
      let touched = false
      const entries: Record<string, CacheEntry> = {}
      for (const [key, entry] of Object.entries(s.entries)) {
        if (key.startsWith(prefix) && entry.fetchedAt !== 0) {
          entries[key] = { ...entry, fetchedAt: 0 }
          touched = true
        } else {
          entries[key] = entry
        }
      }
      return touched ? { entries } : s
    }),
  clear: () => set({ entries: {} }),
}))

/* In-flight promises live outside React state: they are not serialisable and
 * must not cause renders. */
const inflight = new Map<string, Promise<unknown>>()

/** Test seam. */
export function __resetQueryCache(): void {
  inflight.clear()
  useQueryStore.setState({ entries: {} })
}

export function isFresh(entry: CacheEntry | undefined, ttlMs: number, now = Date.now()): boolean {
  return entry !== undefined && entry.fetchedAt !== 0 && now - entry.fetchedAt < ttlMs
}

export function invalidateQueries(prefix: string): void {
  useQueryStore.getState().invalidate(prefix)
}

/**
 * Returns cached data when fresh, otherwise runs `fetcher` once per key no
 * matter how many callers arrive while it is pending.
 */
export async function fetchCached<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlMs: number,
  options: { force?: boolean } = {},
): Promise<T> {
  const { entries, setEntry } = useQueryStore.getState()
  const entry = entries[key] as CacheEntry<T> | undefined
  if (!options.force && isFresh(entry, ttlMs)) return entry!.data

  const pending = inflight.get(key)
  if (pending) return pending as Promise<T>

  const request = fetcher()
    .then(data => { setEntry(key, data); return data })
    .finally(() => { inflight.delete(key) })
  inflight.set(key, request)
  return request
}

/** fetch() that turns the API's `{ error }` body into a thrown Error. */
export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: string }
    throw new Error(body.error || `โหลดข้อมูลไม่สำเร็จ (${res.status})`)
  }
  return res.json() as Promise<T>
}

export type CachedResult<T> = {
  data: T | undefined
  /** A request for this key is in flight. */
  loading: boolean
  error: string | null
  /** Data is being shown from a stale entry (after an invalidation or past TTL). */
  isStale: boolean
  /** Bypass the cache for this key now. */
  refresh: () => Promise<void>
}

/**
 * Subscribe a component to a cache key. Pass `null` as the key to disable.
 *
 * The fetcher is read through a ref so an inline arrow does not retrigger the
 * effect on every render; only the key and TTL do.
 */
export function useCached<T>(key: string | null, fetcher: () => Promise<T>, ttlMs: number): CachedResult<T> {
  const entry = useQueryStore(s => (key ? s.entries[key] : undefined)) as CacheEntry<T> | undefined
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetcherRef = useRef(fetcher)
  useEffect(() => { fetcherRef.current = fetcher })

  const fetchedAt = entry?.fetchedAt ?? 0

  useEffect(() => {
    if (!key) return
    if (fetchedAt !== 0 && Date.now() - fetchedAt < ttlMs) return
    let active = true
    void (async () => {
      setLoading(true)
      setError(null)
      try {
        await fetchCached(key, () => fetcherRef.current(), ttlMs)
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'โหลดข้อมูลไม่สำเร็จ')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => { active = false }
  }, [key, fetchedAt, ttlMs])

  const refresh = useCallback(async () => {
    if (!key) return
    setLoading(true)
    setError(null)
    try {
      await fetchCached(key, () => fetcherRef.current(), ttlMs, { force: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'โหลดข้อมูลไม่สำเร็จ')
    } finally {
      setLoading(false)
    }
  }, [key, ttlMs])

  return {
    data: entry?.data,
    loading,
    error,
    isStale: entry !== undefined && !isFresh(entry, ttlMs),
    refresh,
  }
}
