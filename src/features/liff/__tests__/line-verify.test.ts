import { verifyLineIdToken } from '../line-verify'
import { BusinessError } from '@/features/shared/transactions'
import { prisma } from '@/lib/prisma'

jest.mock('@/lib/prisma', () => ({
  prisma: { shop: { findUnique: jest.fn() } },
}))

const findUnique = prisma.shop.findUnique as unknown as jest.Mock
const CHANNEL_ID = '2000000001'

function lineResponds(body: unknown, ok = true) {
  global.fetch = jest.fn().mockResolvedValue({ ok, json: async () => body }) as unknown as typeof fetch
}

describe('verifyLineIdToken', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
    findUnique.mockResolvedValue({ lineChannelId: CHANNEL_ID })
  })
  afterAll(() => { global.fetch = originalFetch })

  it('returns the LINE user id that LINE vouches for', async () => {
    lineResponds({ sub: 'U123', aud: CHANNEL_ID, exp: Math.floor(Date.now() / 1000) + 3600, name: 'สมชาย' })
    await expect(verifyLineIdToken('token', 'shop_1')).resolves.toEqual({
      lineUserId: 'U123', displayName: 'สมชาย', email: null,
    })
  })

  it('sends the shop channel id as client_id', async () => {
    lineResponds({ sub: 'U123', aud: CHANNEL_ID })
    await verifyLineIdToken('the-token', 'shop_1')
    const [, init] = (global.fetch as jest.Mock).mock.calls[0]
    expect(String(init.body)).toContain(`client_id=${CHANNEL_ID}`)
    expect(String(init.body)).toContain('id_token=the-token')
  })

  it('rejects a blank token without calling LINE', async () => {
    lineResponds({})
    await expect(verifyLineIdToken('   ', 'shop_1')).rejects.toBeInstanceOf(BusinessError)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('refuses when the shop has no channel id configured', async () => {
    findUnique.mockResolvedValue({ lineChannelId: null })
    lineResponds({})
    await expect(verifyLineIdToken('token', 'shop_1')).rejects.toBeInstanceOf(BusinessError)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('rejects a token LINE does not accept', async () => {
    lineResponds({ error: 'invalid_request' }, false)
    await expect(verifyLineIdToken('token', 'shop_1')).rejects.toBeInstanceOf(BusinessError)
  })

  it('rejects a token issued for another channel', async () => {
    lineResponds({ sub: 'U123', aud: '2000000999' })
    await expect(verifyLineIdToken('token', 'shop_1')).rejects.toThrow('ไม่ตรงกับร้านนี้')
  })

  it('rejects an expired token', async () => {
    lineResponds({ sub: 'U123', aud: CHANNEL_ID, exp: Math.floor(Date.now() / 1000) - 10 })
    await expect(verifyLineIdToken('token', 'shop_1')).rejects.toThrow('หมดอายุ')
  })

  it('rejects a payload with no subject', async () => {
    lineResponds({ aud: CHANNEL_ID })
    await expect(verifyLineIdToken('token', 'shop_1')).rejects.toBeInstanceOf(BusinessError)
  })

  it('surfaces a network failure as a business error', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('ECONNRESET')) as unknown as typeof fetch
    await expect(verifyLineIdToken('token', 'shop_1')).rejects.toBeInstanceOf(BusinessError)
  })
})
