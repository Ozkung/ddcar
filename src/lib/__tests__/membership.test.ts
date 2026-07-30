import { tierForBalance, pointMultiplier, pointsForJob } from '@/lib/membership'

describe('tierForBalance', () => {
  it('returns SILVER for 0 points', () => {
    expect(tierForBalance(0)).toBe('SILVER')
  })

  it('returns SILVER just below the GOLD threshold', () => {
    expect(tierForBalance(999)).toBe('SILVER')
  })

  it('returns GOLD at the threshold', () => {
    expect(tierForBalance(1000)).toBe('GOLD')
  })

  it('returns GOLD just below the PLATINUM threshold', () => {
    expect(tierForBalance(4999)).toBe('GOLD')
  })

  it('returns PLATINUM at the threshold', () => {
    expect(tierForBalance(5000)).toBe('PLATINUM')
  })

  it('returns PLATINUM for a very high balance', () => {
    expect(tierForBalance(100000)).toBe('PLATINUM')
  })
})

describe('pointMultiplier', () => {
  it('SILVER is x1', () => {
    expect(pointMultiplier('SILVER')).toBe(1)
  })

  it('GOLD is x1.25', () => {
    expect(pointMultiplier('GOLD')).toBe(1.25)
  })

  it('PLATINUM is x1.5', () => {
    expect(pointMultiplier('PLATINUM')).toBe(1.5)
  })
})

describe('pointsForJob', () => {
  it('floors base points per 100 baht for SILVER', () => {
    expect(pointsForJob(950, 'SILVER')).toBe(9)
  })

  it('applies the GOLD multiplier and floors the result', () => {
    expect(pointsForJob(950, 'GOLD')).toBe(11)
  })

  it('applies the PLATINUM multiplier and floors the result', () => {
    expect(pointsForJob(950, 'PLATINUM')).toBe(13)
  })

  it('returns 0 for totalPrice under 100', () => {
    expect(pointsForJob(50, 'SILVER')).toBe(0)
  })
})
