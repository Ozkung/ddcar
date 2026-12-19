import { decryptLineSecret, encryptLineSecret } from '../crypto'

describe('line-oa crypto', () => {
  const originalKey = process.env.LINE_OA_ENCRYPTION_KEY
  const originalAuth = process.env.AUTH_SECRET

  beforeAll(() => {
    process.env.LINE_OA_ENCRYPTION_KEY = 'test-encryption-key-for-line-oa'
  })

  afterAll(() => {
    if (originalKey === undefined) delete process.env.LINE_OA_ENCRYPTION_KEY
    else process.env.LINE_OA_ENCRYPTION_KEY = originalKey
    if (originalAuth === undefined) delete process.env.AUTH_SECRET
    else process.env.AUTH_SECRET = originalAuth
  })

  it('encrypts and decrypts secret values round-trip with random IV', () => {
    const plain = 'my-line-channel-secret-123456'
    const c1 = encryptLineSecret(plain)
    const c2 = encryptLineSecret(plain)
    expect(c1).toMatch(/^v1:/)
    expect(c1).not.toBe(plain)
    expect(c1).not.toBe(c2)
    expect(decryptLineSecret(c1)).toBe(plain)
    expect(decryptLineSecret(c2)).toBe(plain)
  })

  it('returns legacy plaintext values unchanged when prefix is absent', () => {
    expect(decryptLineSecret('plain-legacy-value')).toBe('plain-legacy-value')
  })
})
