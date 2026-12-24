import { serializeMoney } from '@/features/shared/money'
import { Prisma } from '@prisma/client'

describe('serializeMoney', () => {
  it('converts Prisma.Decimal to number', () => {
    expect(serializeMoney(new Prisma.Decimal('123.45'))).toBe(123.45)
    expect(serializeMoney(new Prisma.Decimal(0))).toBe(0)
  })

  it('preserves Date and primitives', () => {
    const d = new Date('2026-01-02T00:00:00Z')
    expect(serializeMoney(d)).toBe(d)
    expect(serializeMoney('x')).toBe('x')
    expect(serializeMoney(5)).toBe(5)
    expect(serializeMoney(null)).toBeNull()
  })

  it('walks arrays and objects deeply', () => {
    const input = {
      total: new Prisma.Decimal('99.90'),
      items: [{ price: new Prisma.Decimal('10.00') }, { price: new Prisma.Decimal('2.50') }],
      meta: { ok: true },
    }
    expect(serializeMoney(input)).toEqual({
      total: 99.9,
      items: [{ price: 10 }, { price: 2.5 }],
      meta: { ok: true },
    })
  })
})
