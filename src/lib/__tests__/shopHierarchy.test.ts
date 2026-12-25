import { getRootShopId } from '@/lib/shopHierarchy'

function mockDb(parents: Record<string, string | null>) {
  return {
    shop: {
      findUnique: jest.fn(async ({ where }: any) => {
        if (!(where.id in parents)) return null
        return { id: where.id, parentId: parents[where.id] }
      }),
    },
  } as any
}

describe('getRootShopId', () => {
  it('returns same id for root shop', async () => {
    const db = mockDb({ A: null })
    await expect(getRootShopId('A', db)).resolves.toBe('A')
  })

  it('walks up to the root', async () => {
    const db = mockDb({ A: null, B: 'A', C: 'B' })
    await expect(getRootShopId('C', db)).resolves.toBe('A')
  })

  it('throws when shop not found', async () => {
    const db = mockDb({})
    await expect(getRootShopId('X', db)).rejects.toThrow('Shop not found: X')
  })

  it('throws on circular hierarchy', async () => {
    const db = mockDb({ A: 'B', B: 'A' })
    await expect(getRootShopId('A', db)).rejects.toThrow('max depth')
  })
})
