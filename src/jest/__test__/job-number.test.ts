import { formatJobNumber, nextJobNumber } from '@/features/jobs/job-number'
import { BusinessError } from '@/features/shared/transactions'

describe('job-number', () => {
  it('formats daily sequence with padding', () => {
    expect(formatJobNumber('2026-05-27', 1)).toBe('DD-20260527-001')
    expect(formatJobNumber('2026-05-27', 12)).toBe('DD-20260527-012')
    expect(formatJobNumber('2026-05-27', 1000)).toBe('DD-20260527-1000')
  })

  it('increments counter via upsert and returns formatted number', async () => {
    const tx = {
      jobNumberCounter: {
        upsert: jest.fn().mockResolvedValue({ date: '2026-05-27', value: 7 }),
      },
    } as any
    await expect(nextJobNumber(tx, '2026-05-27')).resolves.toBe('DD-20260527-007')
    expect(tx.jobNumberCounter.upsert).toHaveBeenCalledWith({
      where: { date: '2026-05-27' },
      create: { date: '2026-05-27', value: 1 },
      update: { value: { increment: 1 } },
    })
  })

  it('rejects invalid date', async () => {
    const tx = { jobNumberCounter: { upsert: jest.fn() } } as any
    await expect(nextJobNumber(tx, '2026-2-1')).rejects.toBeInstanceOf(BusinessError)
    await expect(nextJobNumber(tx, 'bad')).rejects.toBeInstanceOf(BusinessError)
    await expect(nextJobNumber(tx, '2026-02-31')).rejects.toBeInstanceOf(BusinessError)
    expect(tx.jobNumberCounter.upsert).not.toHaveBeenCalled()
  })
})
