import { Prisma } from '@prisma/client'

// Keep monetary values numeric at the existing HTTP boundary.
export function serializeMoney(value: unknown): unknown {
  if (Prisma.Decimal.isDecimal(value)) return Number(value)
  if (value instanceof Date) return value
  if (Array.isArray(value)) return value.map(serializeMoney)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, serializeMoney(item)]))
  }
  return value
}

export function moneyResponse(value: unknown, init?: ResponseInit) {
  return Response.json(serializeMoney(value), init)
}
