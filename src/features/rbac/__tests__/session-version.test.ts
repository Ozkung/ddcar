import { getCurrentAccess, requireApiPermission } from '../rbac.service'
import { SYSTEM_ROLE_CODES } from '../permissions'
import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'

jest.mock('@/lib/prisma', () => ({
  prisma: { user: { findUnique: jest.fn() } },
}))
jest.mock('@/auth', () => ({ auth: jest.fn() }))
jest.mock('next/navigation', () => ({ redirect: jest.fn() }))

const findUnique = prisma.user.findUnique as unknown as jest.Mock
const mockAuth = auth as unknown as jest.Mock

function dbUser(sessionVersion: number) {
  return {
    id: 'u1', shopId: 'shop_1', name: 'ช่างเอ', email: 'a@b.com', avatar: null,
    isActive: true, sessionVersion,
    shop: { name: 'สาขาหลัก' },
    role: {
      id: 'role_tech', code: SYSTEM_ROLE_CODES.TECH, name: 'ช่าง', color: 'default',
      isSystem: true, shopId: null, loginScope: 'STAFF',
      permissions: [{ permission: { code: 'jobs.view' } }],
    },
  }
}

function session(sessionVersion: unknown) {
  return { user: { id: 'u1', sessionVersion } }
}

beforeEach(() => jest.clearAllMocks())

describe('session version enforcement', () => {
  it('accepts a token whose version matches the stored one', async () => {
    mockAuth.mockResolvedValue(session(3))
    findUnique.mockResolvedValue(dbUser(3))
    await expect(getCurrentAccess()).resolves.toMatchObject({ userId: 'u1', sessionVersion: 3 })
  })

  it('refuses a token minted before the password changed', async () => {
    mockAuth.mockResolvedValue(session(2))
    findUnique.mockResolvedValue(dbUser(3))
    await expect(getCurrentAccess()).resolves.toBeNull()
  })

  it('treats a token issued before the field existed as version 0', async () => {
    mockAuth.mockResolvedValue(session(undefined))
    findUnique.mockResolvedValue(dbUser(0))
    await expect(getCurrentAccess()).resolves.toMatchObject({ userId: 'u1' })

    mockAuth.mockResolvedValue(session(undefined))
    findUnique.mockResolvedValue(dbUser(1))
    await expect(getCurrentAccess()).resolves.toBeNull()
  })

  it('answers 401 from requireApiPermission on a stale token', async () => {
    mockAuth.mockResolvedValue(session(0))
    findUnique.mockResolvedValue(dbUser(5))
    const result = await requireApiPermission()
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.response.status).toBe(401)
  })

  it('still refuses a deactivated user', async () => {
    mockAuth.mockResolvedValue(session(0))
    findUnique.mockResolvedValue({ ...dbUser(0), isActive: false })
    await expect(getCurrentAccess()).resolves.toBeNull()
  })
})
