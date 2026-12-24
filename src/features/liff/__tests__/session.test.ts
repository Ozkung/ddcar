import { createHmac } from 'crypto'
import { issueLiffToken, readLiffToken, type LiffTokenClaims } from '../session'
import { BusinessError } from '@/features/shared/transactions'

describe('LIFF session token', () => {
  const originalSecret = process.env.AUTH_SECRET
  const claims: LiffTokenClaims = {
    registrationId: 'reg_1',
    memberId: 'mem_1',
    lineUserId: 'U0000000000000000000000000000001',
    shopId: 'shop_1',
    rootShopId: 'root_1',
  }

  beforeAll(() => { process.env.AUTH_SECRET = 'test-auth-secret-for-liff-session' })
  afterAll(() => {
    if (originalSecret === undefined) delete process.env.AUTH_SECRET
    else process.env.AUTH_SECRET = originalSecret
  })

  it('round-trips every claim', async () => {
    const token = await issueLiffToken(claims)
    await expect(readLiffToken(token)).resolves.toEqual(claims)
  })

  it('rejects an empty token', async () => {
    await expect(readLiffToken('')).rejects.toBeInstanceOf(BusinessError)
  })

  it('rejects a tampered payload', async () => {
    const token = await issueLiffToken(claims)
    const [version, payload, signature] = token.split('.')
    const forged = Buffer.from(JSON.stringify({
      ...JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')),
      registrationId: 'reg_victim',
    }), 'utf8').toString('base64url')
    await expect(readLiffToken(`${version}.${forged}.${signature}`)).rejects.toBeInstanceOf(BusinessError)
  })

  it('rejects a token that has expired', async () => {
    const token = await issueLiffToken(claims)
    const [version, payload] = token.split('.')
    const stale = { ...JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')), exp: Math.floor(Date.now() / 1000) - 5 }
    const body = `${version}.${Buffer.from(JSON.stringify(stale), 'utf8').toString('base64url')}`
    const resigned = createHmac('sha256', createHmac('sha256', process.env.AUTH_SECRET!).update('liff-session').digest())
      .update(body).digest('base64url')
    await expect(readLiffToken(`${body}.${resigned}`)).rejects.toThrow('หมดอายุ')
  })

  it('rejects a malformed token', async () => {
    await expect(readLiffToken('not-a-token')).rejects.toBeInstanceOf(BusinessError)
    await expect(readLiffToken('v2.abc.def')).rejects.toBeInstanceOf(BusinessError)
  })

  it('rejects a token signed with a different secret', async () => {
    const token = await issueLiffToken(claims)
    process.env.AUTH_SECRET = 'a-completely-different-secret-value'
    try {
      await expect(readLiffToken(token)).rejects.toBeInstanceOf(BusinessError)
    } finally {
      process.env.AUTH_SECRET = 'test-auth-secret-for-liff-session'
    }
  })
})
