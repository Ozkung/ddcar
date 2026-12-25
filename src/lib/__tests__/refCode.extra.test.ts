import { createShopWithRefCode, randomRefCode } from '../refCode'
import { prisma } from '../prisma'

jest.mock('../prisma', () => ({
  prisma: { shop: { findUnique: jest.fn() } },
}))

const findUnique = prisma.shop.findUnique as unknown as jest.Mock

/** What Prisma raises when the refCode unique index is violated. */
function uniqueViolation(target: string[] = ['refCode']) {
  return Object.assign(new Error('Unique constraint failed'), { code: 'P2002', meta: { target } })
}

beforeEach(() => {
  jest.clearAllMocks()
  findUnique.mockResolvedValue(null) // every generated code is free
})

describe('randomRefCode', () => {
  it('produces 5 characters from the unambiguous alphabet', () => {
    for (let i = 0; i < 200; i++) {
      expect(randomRefCode()).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/)
    }
  })

  it('never emits the look-alike characters', () => {
    const seen = new Set(Array.from({ length: 500 }, () => randomRefCode()).join(''))
    for (const ch of ['O', '0', 'I', '1']) expect(seen.has(ch)).toBe(false)
  })
})

describe('createShopWithRefCode', () => {
  it('passes a generated code to the creator and returns its result', async () => {
    const create = jest.fn(async (refCode: string) => ({ refCode }))
    const result = await createShopWithRefCode(create)
    expect(create).toHaveBeenCalledTimes(1)
    expect(result).toEqual({ refCode: create.mock.calls[0][0] })
    expect(create.mock.calls[0][0]).toMatch(/^[A-Z2-9]{5}$/)
  })

  it('retries with a new code when two sign-ups collide', async () => {
    const create = jest.fn()
      .mockRejectedValueOnce(uniqueViolation())
      .mockImplementation(async (refCode: string) => ({ refCode }))
    await expect(createShopWithRefCode(create)).resolves.toBeDefined()
    expect(create).toHaveBeenCalledTimes(2)
    expect(create.mock.calls[0][0]).not.toBe(create.mock.calls[1][0])
  })

  it('gives up after the attempt budget', async () => {
    const create = jest.fn().mockRejectedValue(uniqueViolation())
    await expect(createShopWithRefCode(create, 3)).rejects.toMatchObject({ code: 'P2002' })
    expect(create).toHaveBeenCalledTimes(3)
  })

  it('does not swallow an unrelated unique violation', async () => {
    const create = jest.fn().mockRejectedValue(uniqueViolation(['email', 'shopId']))
    await expect(createShopWithRefCode(create)).rejects.toMatchObject({ code: 'P2002' })
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('does not retry an ordinary failure', async () => {
    const create = jest.fn().mockRejectedValue(new Error('connection lost'))
    await expect(createShopWithRefCode(create)).rejects.toThrow('connection lost')
    expect(create).toHaveBeenCalledTimes(1)
  })
})
