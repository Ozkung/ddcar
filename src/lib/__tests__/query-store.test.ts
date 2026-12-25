import { __resetQueryCache, fetchCached, invalidateQueries, isFresh, useQueryStore } from '../query-store'

const TTL = 10_000

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-26T09:00:00Z'))
  __resetQueryCache()
})
afterEach(() => jest.useRealTimers())

function fetcherReturning<T>(values: T[]) {
  let i = 0
  return jest.fn(async () => values[Math.min(i++, values.length - 1)]!)
}

describe('fetchCached', () => {
  it('fetches once and serves the cached value inside the TTL', async () => {
    const fetcher = fetcherReturning(['first', 'second'])
    await expect(fetchCached('k', fetcher, TTL)).resolves.toBe('first')
    jest.advanceTimersByTime(TTL - 1)
    await expect(fetchCached('k', fetcher, TTL)).resolves.toBe('first')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('refetches once the TTL has lapsed', async () => {
    const fetcher = fetcherReturning(['first', 'second'])
    await fetchCached('k', fetcher, TTL)
    jest.advanceTimersByTime(TTL)
    await expect(fetchCached('k', fetcher, TTL)).resolves.toBe('second')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('collapses concurrent requests for one key into a single fetch', async () => {
    let release!: (v: string) => void
    const fetcher = jest.fn(() => new Promise<string>(resolve => { release = resolve }))
    const a = fetchCached('k', fetcher, TTL)
    const b = fetchCached('k', fetcher, TTL)
    const c = fetchCached('k', fetcher, TTL)
    expect(fetcher).toHaveBeenCalledTimes(1)
    release('shared')
    await expect(Promise.all([a, b, c])).resolves.toEqual(['shared', 'shared', 'shared'])
  })

  it('keeps different keys apart', async () => {
    const fa = fetcherReturning(['A'])
    const fb = fetcherReturning(['B'])
    await expect(fetchCached('a', fa, TTL)).resolves.toBe('A')
    await expect(fetchCached('b', fb, TTL)).resolves.toBe('B')
    expect(fa).toHaveBeenCalledTimes(1)
    expect(fb).toHaveBeenCalledTimes(1)
  })

  it('bypasses a fresh entry when forced', async () => {
    const fetcher = fetcherReturning(['first', 'second'])
    await fetchCached('k', fetcher, TTL)
    await expect(fetchCached('k', fetcher, TTL, { force: true })).resolves.toBe('second')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('does not poison the cache when the fetcher fails', async () => {
    const fetcher = jest.fn<Promise<string>, []>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce('recovered')
    await expect(fetchCached('k', fetcher, TTL)).rejects.toThrow('network')
    expect(useQueryStore.getState().entries['k']).toBeUndefined()
    // The failed promise must not stay registered as in flight.
    await expect(fetchCached('k', fetcher, TTL)).resolves.toBe('recovered')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})

describe('invalidateQueries', () => {
  it('marks matching keys stale but leaves their data in place', async () => {
    await fetchCached('jobs:list:page=1', async () => 'page one', TTL)
    await fetchCached('jobs:detail:42', async () => 'job 42', TTL)
    await fetchCached('ref:techs', async () => ['tech'], TTL)

    invalidateQueries('jobs:')

    const { entries } = useQueryStore.getState()
    expect(entries['jobs:list:page=1']).toEqual({ data: 'page one', fetchedAt: 0 })
    expect(entries['jobs:detail:42']).toEqual({ data: 'job 42', fetchedAt: 0 })
    expect(entries['ref:techs']!.fetchedAt).not.toBe(0)
    expect(isFresh(entries['jobs:list:page=1'], TTL)).toBe(false)
    expect(isFresh(entries['ref:techs'], TTL)).toBe(true)
  })

  it('causes the next read to refetch', async () => {
    const fetcher = fetcherReturning(['old', 'new'])
    await fetchCached('jobs:list:x', fetcher, TTL)
    invalidateQueries('jobs:list:')
    await expect(fetchCached('jobs:list:x', fetcher, TTL)).resolves.toBe('new')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('is a no-op on keys that are already stale or absent', async () => {
    await fetchCached('k', async () => 1, TTL)
    invalidateQueries('k')
    const before = useQueryStore.getState().entries
    invalidateQueries('k')
    invalidateQueries('nothing-matches')
    // Same object back means no spurious store update, hence no re-renders.
    expect(useQueryStore.getState().entries).toBe(before)
  })
})

describe('isFresh', () => {
  it('treats a missing or zeroed entry as stale', () => {
    expect(isFresh(undefined, TTL)).toBe(false)
    expect(isFresh({ data: 1, fetchedAt: 0 }, TTL)).toBe(false)
  })

  it('is fresh strictly inside the window', () => {
    const now = Date.now()
    expect(isFresh({ data: 1, fetchedAt: now - TTL + 1 }, TTL, now)).toBe(true)
    expect(isFresh({ data: 1, fetchedAt: now - TTL }, TTL, now)).toBe(false)
  })
})
