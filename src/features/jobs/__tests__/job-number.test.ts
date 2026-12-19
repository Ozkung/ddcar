import { formatJobNumber } from '../job-number'

describe('formatJobNumber', () => {
  it('formats daily sequences with at least three digits', () => {
    expect(formatJobNumber('2026-05-27', 1)).toBe('DD-20260527-001')
    expect(formatJobNumber('2026-05-27', 1000)).toBe('DD-20260527-1000')
  })
})
