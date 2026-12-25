import { formatJobNumber, nextJobNumber } from '@/features/jobs/job-number'
import { BusinessError } from '@/features/shared/transactions'

describe('job-number', () => {
  it('formats daily sequence with padding', () => {
    expect(formatJobNumber('2026-05-27', 1)).toBe('DD-20260527-001')
    expect(formatJobNumber('2026-05-27', 12)).toBe('DD-20260527-012')
    expect(formatJobNumber('2026-05-27', 1000)).toBe('DD-20260527-1000')
  })

  it('increments a per-shop counter and returns the formatted number', async () => {
    const tx = {
      jobNumberCounter: {
        upsert: jest.fn().mockResolvedValue({ shopId: 'shop_a', date: '2026-05-27', value: 7 }),
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any
    await expect(nextJobNumber(tx, 'shop_a', '2026-05-27')).resolves.toBe('DD-20260527-007')
    expect(tx.jobNumberCounter.upsert).toHaveBeenCalledWith({
      where: { shopId_date: { shopId: 'shop_a', date: '2026-05-27' } },
      create: { shopId: 'shop_a', date: '2026-05-27', value: 1 },
      update: { value: { increment: 1 } },
    })
  })

  it('keeps each shop on its own sequence for the same day', async () => {
    const counters: Record<string, number> = {}
    const tx = {
      jobNumberCounter: {
        upsert: jest.fn(async ({ where }: { where: { shopId_date: { shopId: string; date: string } } }) => {
          const key = `${where.shopId_date.shopId}|${where.shopId_date.date}`
          counters[key] = (counters[key] ?? 0) + 1
          return { value: counters[key] }
        }),
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any
    // Shop B creating jobs must not advance shop A's numbering.
    await expect(nextJobNumber(tx, 'shop_a', '2026-05-27')).resolves.toBe('DD-20260527-001')
    await expect(nextJobNumber(tx, 'shop_b', '2026-05-27')).resolves.toBe('DD-20260527-001')
    await expect(nextJobNumber(tx, 'shop_b', '2026-05-27')).resolves.toBe('DD-20260527-002')
    await expect(nextJobNumber(tx, 'shop_a', '2026-05-27')).resolves.toBe('DD-20260527-002')
  })

  it('rejects invalid date', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tx = { jobNumberCounter: { upsert: jest.fn() } } as any
    await expect(nextJobNumber(tx, 'shop_a', '2026-2-1')).rejects.toBeInstanceOf(BusinessError)
    await expect(nextJobNumber(tx, 'shop_a', 'bad')).rejects.toBeInstanceOf(BusinessError)
    await expect(nextJobNumber(tx, 'shop_a', '2026-02-31')).rejects.toBeInstanceOf(BusinessError)
    expect(tx.jobNumberCounter.upsert).not.toHaveBeenCalled()
  })
})
