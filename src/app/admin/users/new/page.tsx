import { prisma } from '@/lib/prisma'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { listRolesForAccess, requirePagePermission } from '@/features/rbac/rbac.service'
import { UserForm } from '@/features/rbac/components/UserForm'

export default async function NewUserPage() {
  const access = await requirePagePermission(PERMISSIONS.USERS_MANAGE, '/admin/users')

  const [roles, shops] = await Promise.all([
    listRolesForAccess(access),
    access.isSuperAdmin
      ? prisma.shop.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } })
      : Promise.resolve([]),
  ])

  return (
    <UserForm
      mode="create"
      roles={roles.map(r => ({
        id: r.id,
        code: r.code,
        name: r.name,
        description: r.description,
        color: r.color,
        loginScope: r.loginScope,
        shopId: r.shopId,
        permissionCount: r.permissionCodes.length,
      }))}
      shops={shops}
      isSuperAdmin={access.isSuperAdmin}
      currentUserId={access.userId}
      currentShopId={access.shopId}
    />
  )
}
