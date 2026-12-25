import bcrypt from 'bcryptjs'
import { SYSTEM_ROLE_CODES } from '@/features/rbac/permissions'

/* NextAuth is only here to capture the provider config so `authorize` can be
 * exercised directly; nothing in the real auth pipeline runs. */
let authorize: (credentials: Record<string, unknown>) => Promise<unknown>

jest.mock('next-auth', () => ({
  __esModule: true,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  default: (config: any) => {
    authorize = config.providers[0].authorize
    return { handlers: {}, signIn: jest.fn(), signOut: jest.fn(), auth: jest.fn() }
  },
}))
jest.mock('next-auth/providers/credentials', () => ({
  __esModule: true,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  default: (options: any) => options,
}))
jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findMany: jest.fn(), findUnique: jest.fn() },
    shop: { findUnique: jest.fn() },
  },
}))

/* These are require() on purpose: jest.mock is hoisted above imports, but the
 * module under test has to be loaded *after* the mocks are registered so that
 * its NextAuth call is captured. */
/* eslint-disable @typescript-eslint/no-require-imports */
const { prisma } = require('@/lib/prisma')
require('@/auth')
/* eslint-enable @typescript-eslint/no-require-imports */

const PASSWORD = 'correct-horse-battery'
let hash: string
let otherHash: string

const systemShopAdminRole = {
  id: 'role_shop_admin', code: SYSTEM_ROLE_CODES.SHOP_ADMIN, name: 'Shop Admin',
  color: 'orange', isSystem: true, shopId: null, loginScope: 'ADMIN',
  permissions: [{ permission: { code: 'jobs.view' } }],
}

beforeAll(async () => {
  hash = await bcrypt.hash(PASSWORD, 4)
  otherHash = await bcrypt.hash('a-different-password', 4)
})
beforeEach(() => jest.clearAllMocks())

describe('admin login path', () => {
  it('signs in the account whose password matches, not merely the oldest row', async () => {
    // Two shops legitimately hold the same admin e-mail: picking one row would
    // let either shop lock the other out.
    prisma.user.findMany.mockResolvedValue([
      { id: 'squatter', name: 'คนมาก่อน', email: 'owner@shop.com', password: otherHash, shopId: 'shop_a', shop: { name: 'ร้าน A' }, role: systemShopAdminRole },
      { id: 'real', name: 'เจ้าของจริง', email: 'owner@shop.com', password: hash, shopId: 'shop_b', shop: { name: 'ร้าน B' }, role: systemShopAdminRole },
    ])
    const user = await authorize({ email: 'owner@shop.com', password: PASSWORD })
    expect(user).toMatchObject({ id: 'real', shopId: 'shop_b', shopName: 'ร้าน B' })
  })

  it('returns null when no candidate password matches', async () => {
    prisma.user.findMany.mockResolvedValue([
      { id: 'a', name: 'a', email: 'owner@shop.com', password: otherHash, shopId: 'shop_a', shop: { name: 'ร้าน A' }, role: systemShopAdminRole },
    ])
    await expect(authorize({ email: 'owner@shop.com', password: PASSWORD })).resolves.toBeNull()
  })

  it('normalises the e-mail and only queries ADMIN-scope active users', async () => {
    prisma.user.findMany.mockResolvedValue([])
    await authorize({ email: '  Owner@Shop.com ', password: PASSWORD })
    expect(prisma.user.findMany.mock.calls[0][0].where).toMatchObject({
      email: 'owner@shop.com', isActive: true, role: { loginScope: 'ADMIN' },
    })
  })

  it('refuses a role that claims SUPER_ADMIN without being the global system role', async () => {
    prisma.user.findMany.mockResolvedValue([
      {
        id: 'escalated', name: 'ปลอม', email: 'x@y.com', password: hash, shopId: 'shop_a',
        shop: { name: 'ร้าน A' },
        role: { ...systemShopAdminRole, id: 'r_forged', code: SYSTEM_ROLE_CODES.SUPER_ADMIN, isSystem: false, shopId: 'shop_a' },
      },
    ])
    await expect(authorize({ email: 'x@y.com', password: PASSWORD })).resolves.toBeNull()
  })

  it('grants every permission to the genuine Super Admin role', async () => {
    prisma.user.findMany.mockResolvedValue([
      {
        id: 'root', name: 'ผู้ดูแลระบบ', email: 'root@y.com', password: hash, shopId: 'shop_a',
        shop: { name: 'ร้าน A' },
        role: { ...systemShopAdminRole, id: 'role_super_admin', code: SYSTEM_ROLE_CODES.SUPER_ADMIN, isSystem: true, shopId: null, permissions: [] },
      },
    ])
    const user = await authorize({ email: 'root@y.com', password: PASSWORD }) as { permissions: string[] }
    expect(user.permissions).toContain('users.manage')
    expect(user.permissions.length).toBeGreaterThan(1)
  })

  it('rejects missing credentials without touching the database', async () => {
    await expect(authorize({ email: '', password: '' })).resolves.toBeNull()
    expect(prisma.user.findMany).not.toHaveBeenCalled()
  })
})

describe('staff login path', () => {
  const staffRole = { ...systemShopAdminRole, id: 'role_tech', code: SYSTEM_ROLE_CODES.TECH, loginScope: 'STAFF' }

  it('resolves the shop by ref code and scopes the user to it', async () => {
    prisma.shop.findUnique.mockResolvedValue({ id: 'shop_a', name: 'ร้าน A' })
    prisma.user.findUnique.mockResolvedValue({
      id: 'tech1', name: 'ช่างเอ', email: 'tech@shop.com', password: hash,
      shopId: 'shop_a', isActive: true, role: staffRole,
    })
    const user = await authorize({ refCode: ' abcde ', email: 'tech@shop.com', password: PASSWORD })
    expect(prisma.shop.findUnique).toHaveBeenCalledWith({ where: { refCode: 'ABCDE' } })
    expect(user).toMatchObject({ id: 'tech1', shopId: 'shop_a', shopName: 'ร้าน A' })
  })

  it('refuses an ADMIN-scope role on the staff path', async () => {
    prisma.shop.findUnique.mockResolvedValue({ id: 'shop_a', name: 'ร้าน A' })
    prisma.user.findUnique.mockResolvedValue({
      id: 'admin1', name: 'เจ้าของ', email: 'owner@shop.com', password: hash,
      shopId: 'shop_a', isActive: true, role: systemShopAdminRole,
    })
    await expect(authorize({ refCode: 'ABCDE', email: 'owner@shop.com', password: PASSWORD })).resolves.toBeNull()
  })

  it('refuses an inactive user', async () => {
    prisma.shop.findUnique.mockResolvedValue({ id: 'shop_a', name: 'ร้าน A' })
    prisma.user.findUnique.mockResolvedValue({
      id: 'tech1', name: 'ช่างเอ', email: 'tech@shop.com', password: hash,
      shopId: 'shop_a', isActive: false, role: staffRole,
    })
    await expect(authorize({ refCode: 'ABCDE', email: 'tech@shop.com', password: PASSWORD })).resolves.toBeNull()
  })

  it('refuses an unknown ref code', async () => {
    prisma.shop.findUnique.mockResolvedValue(null)
    await expect(authorize({ refCode: 'ZZZZZ', email: 'tech@shop.com', password: PASSWORD })).resolves.toBeNull()
    expect(prisma.user.findUnique).not.toHaveBeenCalled()
  })
})
