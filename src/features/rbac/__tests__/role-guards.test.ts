import { createRole, updateRole, resolveAssignableRole, type LiveAccess } from '../rbac.service'
import { ALL_PERMISSION_CODES, PERMISSIONS, SYSTEM_ROLE_CODES } from '../permissions'
import { BusinessError } from '@/features/shared/transactions'
import { prisma } from '@/lib/prisma'

jest.mock('@/lib/prisma', () => ({
  prisma: {
    role: { findFirst: jest.fn(), findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() },
    shop: { findUnique: jest.fn() },
    permission: { findMany: jest.fn() },
    rolePermission: { deleteMany: jest.fn(), createMany: jest.fn() },
    $transaction: jest.fn(),
  },
}))

jest.mock('next/navigation', () => ({ redirect: jest.fn() }))
jest.mock('@/auth', () => ({ auth: jest.fn() }))

const shopAdmin: LiveAccess = {
  userId: 'u1', sessionVersion: 0, shopId: 'shop_1', shopName: 'สาขาหลัก', name: 'เจ้าของร้าน', email: 'a@b.com',
  avatar: null, roleId: 'role_shop_admin', roleCode: SYSTEM_ROLE_CODES.SHOP_ADMIN, roleName: 'Shop Admin',
  roleColor: 'orange', roleIsSystem: true, roleLoginScope: 'ADMIN',
  permissions: ALL_PERMISSION_CODES.filter(c => c !== PERMISSIONS.JOBS_ASSIGNABLE),
  isSuperAdmin: false,
}
const superAdmin: LiveAccess = {
  ...shopAdmin, userId: 'u0', roleId: 'role_super_admin',
  roleCode: SYSTEM_ROLE_CODES.SUPER_ADMIN, roleName: 'Super Admin',
  permissions: [...ALL_PERMISSION_CODES], isSuperAdmin: true,
}

beforeEach(() => {
  jest.clearAllMocks()
  ;(prisma.shop.findUnique as jest.Mock).mockResolvedValue({ id: 'shop_1' })
  ;(prisma.role.findFirst as jest.Mock).mockResolvedValue(null) // no duplicate code
  ;(prisma.permission.findMany as jest.Mock).mockResolvedValue([])
})

describe('createRole guards', () => {
  it.each(Object.values(SYSTEM_ROLE_CODES))('refuses the reserved code %s', async (code) => {
    await expect(createRole({ code, name: 'ลองของ' }, superAdmin)).rejects.toThrow('สงวนไว้สำหรับระบบ')
    expect(prisma.role.create).not.toHaveBeenCalled()
  })

  it('refuses free text that normalises onto a reserved code', async () => {
    await expect(createRole({ code: 'super admin', name: 'ลองของ' }, shopAdmin)).rejects.toThrow('สงวนไว้สำหรับระบบ')
    expect(prisma.role.create).not.toHaveBeenCalled()
  })

  it('refuses ADMIN login scope from a non-super-admin', async () => {
    await expect(createRole({ code: 'CASHIER', name: 'แคชเชียร์', loginScope: 'ADMIN' }, shopAdmin))
      .rejects.toMatchObject({ status: 403 })
    expect(prisma.role.create).not.toHaveBeenCalled()
  })

  it('allows ADMIN login scope for a super admin', async () => {
    ;(prisma.role.create as jest.Mock).mockResolvedValue({
      id: 'r1', code: 'REGIONAL', name: 'ผู้จัดการเขต', description: null, color: 'blue',
      isSystem: false, loginScope: 'ADMIN', shopId: 'shop_1', shop: { name: 'สาขาหลัก' },
      permissions: [], _count: { users: 0 }, createdAt: new Date(), updatedAt: new Date(),
    })
    const role = await createRole({ code: 'REGIONAL', name: 'ผู้จัดการเขต', loginScope: 'ADMIN' }, superAdmin)
    expect(role.loginScope).toBe('ADMIN')
    expect((prisma.role.create as jest.Mock).mock.calls[0][0].data.loginScope).toBe('ADMIN')
  })

  it('downgrades an omitted login scope to STAFF', async () => {
    ;(prisma.role.create as jest.Mock).mockResolvedValue({
      id: 'r1', code: 'CASHIER', name: 'แคชเชียร์', description: null, color: 'blue',
      isSystem: false, loginScope: 'STAFF', shopId: 'shop_1', shop: { name: 'สาขาหลัก' },
      permissions: [], _count: { users: 0 }, createdAt: new Date(), updatedAt: new Date(),
    })
    await createRole({ code: 'CASHIER', name: 'แคชเชียร์' }, shopAdmin)
    expect((prisma.role.create as jest.Mock).mock.calls[0][0].data.loginScope).toBe('STAFF')
  })

  it('still refuses granting a permission the actor lacks', async () => {
    await expect(createRole(
      { code: 'CASHIER', name: 'แคชเชียร์', permissionCodes: [PERMISSIONS.JOBS_ASSIGNABLE] },
      shopAdmin,
    )).rejects.toMatchObject({ status: 403 })
  })
})

describe('updateRole guards', () => {
  beforeEach(() => {
    ;(prisma.role.findUnique as jest.Mock).mockResolvedValue({
      id: 'r1', code: 'CASHIER', name: 'แคชเชียร์', isSystem: false, shopId: 'shop_1',
      loginScope: 'STAFF', permissions: [],
    })
  })

  it('refuses raising login scope to ADMIN as a shop admin', async () => {
    await expect(updateRole('r1', { loginScope: 'ADMIN' }, shopAdmin)).rejects.toMatchObject({ status: 403 })
    expect(prisma.$transaction).not.toHaveBeenCalled()
  })

  it('lets a super admin raise login scope to ADMIN', async () => {
    ;(prisma.$transaction as jest.Mock).mockImplementation(async (fn) => fn({
      rolePermission: { deleteMany: jest.fn(), createMany: jest.fn() },
      role: {
        update: jest.fn().mockResolvedValue({
          id: 'r1', code: 'CASHIER', name: 'แคชเชียร์', description: null, color: 'blue',
          isSystem: false, loginScope: 'ADMIN', shopId: 'shop_1', shop: { name: 'สาขาหลัก' },
          permissions: [], _count: { users: 0 }, createdAt: new Date(), updatedAt: new Date(),
        }),
      },
    }))
    const role = await updateRole('r1', { loginScope: 'ADMIN' }, superAdmin)
    expect(role.loginScope).toBe('ADMIN')
  })
})

describe('resolveAssignableRole guards', () => {
  it('refuses a role that claims SUPER_ADMIN without being the system role', async () => {
    ;(prisma.role.findUnique as jest.Mock).mockResolvedValue({
      id: 'r_forged', code: SYSTEM_ROLE_CODES.SUPER_ADMIN, name: 'ของปลอม',
      shopId: 'shop_1', isSystem: false,
    })
    await expect(resolveAssignableRole('r_forged', 'shop_1', superAdmin)).rejects.toBeInstanceOf(BusinessError)
    await expect(resolveAssignableRole('r_forged', 'shop_1', shopAdmin)).rejects.toBeInstanceOf(BusinessError)
  })

  it('still blocks a shop admin from assigning the real Super Admin role', async () => {
    ;(prisma.role.findUnique as jest.Mock).mockResolvedValue({
      id: 'role_super_admin', code: SYSTEM_ROLE_CODES.SUPER_ADMIN, name: 'Super Admin',
      shopId: null, isSystem: true,
    })
    await expect(resolveAssignableRole('role_super_admin', 'shop_1', shopAdmin)).rejects.toMatchObject({ status: 403 })
  })
})
