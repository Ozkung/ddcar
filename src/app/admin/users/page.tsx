import { prisma } from '@/lib/prisma'
import { hasPermission, PERMISSIONS } from '@/features/rbac/permissions'
import { listPermissions, listRolesForAccess, requirePagePermission } from '@/features/rbac/rbac.service'
import { UsersAndRolesManager } from '@/features/rbac/components/UsersAndRolesManager'

export default async function UsersPage() {
  const access = await requirePagePermission([PERMISSIONS.USERS_VIEW, PERMISSIONS.ROLES_VIEW])
  const canViewUsers = hasPermission(access, PERMISSIONS.USERS_VIEW)
  const canViewRoles = hasPermission(access, PERMISSIONS.ROLES_VIEW)

  const [users, roles, permissions] = await Promise.all([
    canViewUsers
      ? prisma.user.findMany({
          where: access.isSuperAdmin ? {} : { shopId: access.shopId },
          select: {
            id: true,
            name: true,
            email: true,
            isActive: true,
            shopId: true,
            shop: { select: { name: true } },
            roleId: true,
            role: { select: { id: true, code: true, name: true, color: true, isSystem: true, loginScope: true } },
          },
          orderBy: { createdAt: 'asc' },
        })
      : Promise.resolve([]),
    listRolesForAccess(access),
    listPermissions(),
  ])

  return (
    <UsersAndRolesManager
      initialUsers={users}
      initialRoles={roles.map(({ createdAt: _c, updatedAt: _u, ...rest }) => rest)}
      permissions={permissions}
      currentUserId={access.userId}
      currentShopId={access.shopId}
      isSuperAdmin={access.isSuperAdmin}
      actorPermissions={access.permissions}
      canViewUsers={canViewUsers}
      canManageUsers={hasPermission(access, PERMISSIONS.USERS_MANAGE)}
      canViewRoles={canViewRoles}
      canManageRoles={hasPermission(access, PERMISSIONS.ROLES_MANAGE)}
      canManageShops={hasPermission(access, PERMISSIONS.SHOPS_MANAGE)}
    />
  )
}
