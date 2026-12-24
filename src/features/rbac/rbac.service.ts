import { redirect } from 'next/navigation'
import { Prisma, type RoleLoginScope } from '@prisma/client'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { BusinessError } from '@/features/shared/transactions'
import {
  ALL_PERMISSION_CODES,
  ALLOWED_ROLE_COLORS,
  RESERVED_ROLE_CODES,
  SYSTEM_ROLE_CODES,
  hasAnyPermission,
  hasPermission,
  isForgedSuperAdminRole,
  isSuperAdmin,
  isSuperAdminRole,
  normalizeRoleCode,
  type PermissionCode,
} from './permissions'

export interface LiveAccess {
  userId: string
  sessionVersion: number
  shopId: string
  shopName: string
  name: string
  email: string
  avatar: string | null
  roleId: string
  roleCode: string
  roleName: string
  roleColor: string
  roleIsSystem: boolean
  roleLoginScope: RoleLoginScope
  permissions: string[]
  isSuperAdmin: boolean
}

export async function getLiveAccessByUserId(userId: string): Promise<LiveAccess | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      shopId: true,
      name: true,
      email: true,
      avatar: true,
      isActive: true,
      sessionVersion: true,
      shop: { select: { name: true } },
      role: {
        select: {
          id: true,
          code: true,
          name: true,
          color: true,
          isSystem: true,
          shopId: true,
          loginScope: true,
          permissions: {
            select: { permission: { select: { code: true } } },
          },
        },
      },
    },
  })
  if (!user || !user.isActive) return null

  // A role carrying the Super Admin code that is not the seeded global one can
  // only come from tampering or a bad migration. Refuse the session outright
  // rather than let `hasPermission`'s roleCode short-circuit grant everything.
  if (isForgedSuperAdminRole(user.role)) {
    console.error(`[rbac] refusing session: role ${user.role.id} claims SUPER_ADMIN but is not the global system role`)
    return null
  }

  const superAdmin = isSuperAdminRole(user.role)
  const permissions = superAdmin
    ? [...ALL_PERMISSION_CODES]
    : user.role.permissions.map(rp => rp.permission.code)

  return {
    userId: user.id,
    sessionVersion: user.sessionVersion,
    shopId: user.shopId,
    shopName: user.shop.name,
    name: user.name,
    email: user.email,
    avatar: user.avatar,
    roleId: user.role.id,
    roleCode: user.role.code,
    roleName: user.role.name,
    roleColor: user.role.color,
    roleIsSystem: user.role.isSystem,
    roleLoginScope: user.role.loginScope,
    permissions,
    isSuperAdmin: superAdmin,
  }
}

/**
 * Rejects a token minted before the user's credentials last changed, so a
 * password change ends sessions that were already open.
 */
function matchesSessionVersion(access: LiveAccess | null, tokenVersion: unknown): access is LiveAccess {
  if (!access) return false
  // Tokens issued before this field existed carry undefined; treat them as
  // version 0, which is what every pre-existing row is set to.
  return access.sessionVersion === (typeof tokenVersion === 'number' ? tokenVersion : 0)
}

export async function getCurrentAccess(): Promise<LiveAccess | null> {
  const session = await auth()
  if (!session?.user?.id) return null
  const access = await getLiveAccessByUserId(session.user.id)
  return matchesSessionVersion(access, session.user.sessionVersion) ? access : null
}

export async function requirePagePermission(
  permission: PermissionCode | readonly PermissionCode[],
  fallbackRedirect = '/dashboard',
): Promise<LiveAccess> {
  const session = await auth()
  if (!session?.user?.id) redirect('/login')
  const access = await getLiveAccessByUserId(session.user.id)
  if (!matchesSessionVersion(access, session.user.sessionVersion)) redirect('/login')
  const allowed = Array.isArray(permission)
    ? hasAnyPermission(access, permission)
    : hasPermission(access, permission as PermissionCode)
  if (!allowed) redirect(fallbackRedirect)
  return access
}

export async function requireApiPermission(
  permission?: PermissionCode | readonly PermissionCode[],
): Promise<{ ok: true; access: LiveAccess } | { ok: false; response: Response }> {
  const session = await auth()
  if (!session?.user?.id) {
    return { ok: false, response: Response.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 }) }
  }
  const access = await getLiveAccessByUserId(session.user.id)
  if (!matchesSessionVersion(access, session.user.sessionVersion)) {
    return { ok: false, response: Response.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 }) }
  }
  if (permission !== undefined) {
    const allowed = Array.isArray(permission)
      ? hasAnyPermission(access, permission)
      : hasPermission(access, permission as PermissionCode)
    if (!allowed) {
      return { ok: false, response: Response.json({ error: 'ไม่มีสิทธิ์ดำเนินการ' }, { status: 403 }) }
    }
  }
  return { ok: true, access }
}

export async function getSystemRoleId(code: string, db: Pick<Prisma.TransactionClient, 'role'> = prisma): Promise<string> {
  const role = await db.role.findFirst({
    where: { code, shopId: null },
    select: { id: true },
  })
  if (!role) throw new BusinessError(`ไม่พบ System Role: ${code}`, 500)
  return role.id
}

export async function listPermissions() {
  return prisma.permission.findMany({
    orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    select: { id: true, code: true, name: true, module: true, description: true, sortOrder: true },
  })
}

export interface RoleDTO {
  id: string
  code: string
  name: string
  description: string | null
  color: string
  isSystem: boolean
  loginScope: RoleLoginScope
  shopId: string | null
  shopName: string | null
  permissionCodes: string[]
  userCount: number
  createdAt: Date
  updatedAt: Date
}

export async function listRolesForAccess(access: Pick<LiveAccess, 'shopId' | 'isSuperAdmin'>): Promise<RoleDTO[]> {
  const where: Prisma.RoleWhereInput = access.isSuperAdmin
    ? {}
    : { OR: [{ shopId: null }, { shopId: access.shopId }] }

  const roles = await prisma.role.findMany({
    where,
    include: {
      shop: { select: { name: true } },
      permissions: { select: { permission: { select: { code: true } } } },
      _count: {
        select: {
          users: access.isSuperAdmin ? true : { where: { shopId: access.shopId } },
        },
      },
    },
    orderBy: [{ isSystem: 'desc' }, { shopId: 'asc' }, { createdAt: 'asc' }],
  })

  return roles.map(r => ({
    id: r.id,
    code: r.code,
    name: r.name,
    description: r.description,
    color: r.color,
    isSystem: r.isSystem,
    loginScope: r.loginScope,
    shopId: r.shopId,
    shopName: r.shop?.name ?? null,
    permissionCodes: isSuperAdminRole(r)
      ? [...ALL_PERMISSION_CODES]
      : r.permissions.map(rp => rp.permission.code),
    userCount: r._count.users,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }))
}

export async function resolveAssignableRole(
  roleId: string,
  targetShopId: string,
  actor: Pick<LiveAccess, 'isSuperAdmin' | 'shopId'>,
) {
  const role = await prisma.role.findUnique({
    where: { id: roleId },
    select: { id: true, code: true, name: true, shopId: true, isSystem: true },
  })
  if (!role) throw new BusinessError('ไม่พบ Role ที่เลือก', 404)
  if (isForgedSuperAdminRole(role)) {
    throw new BusinessError('Role นี้ไม่ถูกต้อง กรุณาติดต่อผู้ดูแลระบบ', 422)
  }
  if (role.code === SYSTEM_ROLE_CODES.SUPER_ADMIN && !actor.isSuperAdmin) {
    throw new BusinessError('ไม่มีสิทธิ์กำหนด Role Super Admin', 403)
  }
  if (role.shopId !== null && role.shopId !== targetShopId) {
    throw new BusinessError('Role นี้ไม่ได้อยู่ในร้านของผู้ใช้งาน', 422)
  }
  if (!actor.isSuperAdmin && role.shopId !== null && role.shopId !== actor.shopId) {
    throw new BusinessError('ไม่มีสิทธิ์ดำเนินการ', 403)
  }
  return role
}

function validatePermissionCodes(codes: unknown): string[] {
  if (!Array.isArray(codes)) throw new BusinessError('รายการสิทธิ์ไม่ถูกต้อง')
  const validSet = new Set<string>(ALL_PERMISSION_CODES)
  const unique = Array.from(new Set(codes.map(c => String(c).trim()).filter(Boolean)))
  for (const code of unique) {
    if (!validSet.has(code)) throw new BusinessError(`ไม่พบสิทธิ์: ${code}`)
  }
  return unique
}

export async function createRole(
  input: {
    code?: string
    name?: string
    description?: string | null
    color?: string
    loginScope?: RoleLoginScope
    permissionCodes?: unknown
    shopId?: string | null
  },
  actor: LiveAccess,
) {
  const name = input.name?.trim()
  if (!name) throw new BusinessError('กรุณาระบุชื่อ Role')
  if (name.length > 60) throw new BusinessError('ชื่อ Role ยาวเกิน 60 ตัวอักษร')

  const code = normalizeRoleCode(input.code || '')
  if (!code || code.length < 2) {
    throw new BusinessError('รหัส Role ต้องเป็นตัวอักษรภาษาอังกฤษ ตัวเลข หรือ _ อย่างน้อย 2 ตัว')
  }
  // normalizeRoleCode('super admin') yields 'SUPER_ADMIN', which would collide
  // with the code `hasPermission` treats as all-access.
  if (RESERVED_ROLE_CODES.includes(code)) {
    throw new BusinessError(`รหัส Role "${code}" สงวนไว้สำหรับระบบ`, 422)
  }

  const color = input.color && ALLOWED_ROLE_COLORS.includes(input.color) ? input.color : 'blue'
  // ADMIN login scope lets a user sign in with e-mail only, bypassing the shop
  // ref code, so it stays a Super Admin decision.
  if (input.loginScope === 'ADMIN' && !actor.isSuperAdmin) {
    throw new BusinessError('เฉพาะ Super Admin เท่านั้นที่กำหนด Role แบบ ADMIN login ได้', 403)
  }
  const loginScope: RoleLoginScope = input.loginScope === 'ADMIN' ? 'ADMIN' : 'STAFF'
  const permissionCodes = validatePermissionCodes(input.permissionCodes ?? [])

  // Only SUPER_ADMIN may create global roles (shopId = null) or roles for other shops.
  const targetShopId = actor.isSuperAdmin
    ? (input.shopId === null ? null : (input.shopId || actor.shopId))
    : actor.shopId

  if (targetShopId !== null) {
    const shop = await prisma.shop.findUnique({ where: { id: targetShopId }, select: { id: true } })
    if (!shop) throw new BusinessError('ไม่พบร้านที่เลือก', 404)
  }

  // Prevent non-super-admins from granting permissions they do not possess
  if (!actor.isSuperAdmin) {
    const forbidden = permissionCodes.find(p => !hasPermission(actor, p))
    if (forbidden) {
      throw new BusinessError(`ไม่สามารถกำหนดสิทธิ์ที่คุณไม่มีได้ (${forbidden})`, 403)
    }
  }

  const dup = await prisma.role.findFirst({
    where: { code, shopId: targetShopId },
    select: { id: true },
  })
  if (dup) throw new BusinessError('รหัส Role นี้มีอยู่แล้ว', 409)

  const permissions = await prisma.permission.findMany({
    where: { code: { in: permissionCodes } },
    select: { id: true },
  })

  try {
    const created = await prisma.role.create({
      data: {
        code,
        name,
        description: input.description?.trim() || null,
        color,
        isSystem: false,
        loginScope,
        shopId: targetShopId,
        permissions: {
          create: permissions.map(p => ({ permissionId: p.id })),
        },
      },
      include: {
        shop: { select: { name: true } },
        permissions: { select: { permission: { select: { code: true } } } },
        _count: { select: { users: true } },
      },
    })

    return {
      id: created.id,
      code: created.code,
      name: created.name,
      description: created.description,
      color: created.color,
      isSystem: created.isSystem,
      loginScope: created.loginScope,
      shopId: created.shopId,
      shopName: created.shop?.name ?? null,
      permissionCodes: created.permissions.map(rp => rp.permission.code),
      userCount: created._count.users,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    } satisfies RoleDTO
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new BusinessError('รหัส Role นี้มีอยู่แล้ว', 409)
    }
    throw err
  }
}

export async function updateRole(
  id: string,
  input: {
    name?: string
    description?: string | null
    color?: string
    loginScope?: RoleLoginScope
    permissionCodes?: unknown
  },
  actor: LiveAccess,
) {
  const existing = await prisma.role.findUnique({
    where: { id },
    include: { permissions: { select: { permission: { select: { code: true } } } } },
  })
  if (!existing) throw new BusinessError('ไม่พบ Role', 404)

  // Global system roles can only be edited by SUPER_ADMIN.
  if (existing.shopId === null && !isSuperAdmin(actor)) {
    throw new BusinessError('เฉพาะ Super Admin เท่านั้นที่แก้ไข System Role ได้', 403)
  }
  if (existing.shopId !== null && !isSuperAdmin(actor) && existing.shopId !== actor.shopId) {
    throw new BusinessError('ไม่มีสิทธิ์ดำเนินการ', 403)
  }

  const data: Prisma.RoleUpdateInput = {}
  if (input.name !== undefined) {
    const name = input.name.trim()
    if (!name || name.length > 60) throw new BusinessError('ชื่อ Role ต้องมีความยาว 1-60 ตัวอักษร')
    data.name = name
  }
  if (input.description !== undefined) {
    data.description = input.description?.trim() || null
  }
  if (input.color !== undefined) {
    if (!ALLOWED_ROLE_COLORS.includes(input.color)) throw new BusinessError('สีไม่ถูกต้อง')
    data.color = input.color
  }
  if (input.loginScope !== undefined && !existing.isSystem) {
    if (input.loginScope === 'ADMIN' && !actor.isSuperAdmin) {
      throw new BusinessError('เฉพาะ Super Admin เท่านั้นที่กำหนด Role แบบ ADMIN login ได้', 403)
    }
    data.loginScope = input.loginScope === 'ADMIN' ? 'ADMIN' : 'STAFF'
  }

  let nextPermissionIds: string[] | null = null
  if (input.permissionCodes !== undefined) {
    if (existing.code === SYSTEM_ROLE_CODES.SUPER_ADMIN) {
      throw new BusinessError('ไม่สามารถแก้ไขสิทธิ์ของ Super Admin ได้', 422)
    }
    const permissionCodes = validatePermissionCodes(input.permissionCodes)
    if (!actor.isSuperAdmin) {
      const forbidden = permissionCodes.find(p => !hasPermission(actor, p))
      if (forbidden) {
        throw new BusinessError(`ไม่สามารถกำหนดสิทธิ์ที่คุณไม่มีได้ (${forbidden})`, 403)
      }
    }
    const perms = await prisma.permission.findMany({
      where: { code: { in: permissionCodes } },
      select: { id: true },
    })
    nextPermissionIds = perms.map(p => p.id)
  }

  const updated = await prisma.$transaction(async tx => {
    if (nextPermissionIds !== null) {
      await tx.rolePermission.deleteMany({ where: { roleId: id } })
      if (nextPermissionIds.length > 0) {
        await tx.rolePermission.createMany({
          data: nextPermissionIds.map(permissionId => ({ roleId: id, permissionId })),
        })
      }
    }
    return tx.role.update({
      where: { id },
      data,
      include: {
        shop: { select: { name: true } },
        permissions: { select: { permission: { select: { code: true } } } },
        _count: {
          select: {
            users: actor.isSuperAdmin ? true : { where: { shopId: actor.shopId } },
          },
        },
      },
    })
  })

  return {
    id: updated.id,
    code: updated.code,
    name: updated.name,
    description: updated.description,
    color: updated.color,
    isSystem: updated.isSystem,
    loginScope: updated.loginScope,
    shopId: updated.shopId,
    shopName: updated.shop?.name ?? null,
    permissionCodes: isSuperAdminRole(updated)
      ? [...ALL_PERMISSION_CODES]
      : updated.permissions.map(rp => rp.permission.code),
    userCount: updated._count.users,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  } satisfies RoleDTO
}

export async function deleteRole(id: string, actor: LiveAccess) {
  const existing = await prisma.role.findUnique({
    where: { id },
    include: { _count: { select: { users: true } } },
  })
  if (!existing) throw new BusinessError('ไม่พบ Role', 404)
  if (existing.isSystem) throw new BusinessError('ไม่สามารถลบ System Role ได้', 422)
  if (!actor.isSuperAdmin && existing.shopId !== actor.shopId) {
    throw new BusinessError('ไม่มีสิทธิ์ดำเนินการ', 403)
  }
  if (existing._count.users > 0) {
    throw new BusinessError(`ไม่สามารถลบได้ เนื่องจากยังมีผู้ใช้งาน ${existing._count.users} คนใช้ Role นี้อยู่`, 409)
  }
  await prisma.role.delete({ where: { id } })
}
