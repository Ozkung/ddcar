import { notFound, redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { PERMISSIONS, SYSTEM_ROLE_CODES } from '@/features/rbac/permissions'
import { listRolesForAccess, requirePagePermission } from '@/features/rbac/rbac.service'
import { UserForm } from '@/features/rbac/components/UserForm'

export default async function EditUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const access = await requirePagePermission(PERMISSIONS.USERS_MANAGE, '/admin/users')

  const [target, roles] = await Promise.all([
    prisma.user.findFirst({
      where: access.isSuperAdmin ? { id } : { id, shopId: access.shopId },
      select: {
        id: true,
        name: true,
        email: true,
        roleId: true,
        shopId: true,
        isActive: true,
        shop: { select: { name: true } },
        role: { select: { code: true } },
      },
    }),
    listRolesForAccess(access),
  ])

  if (!target) notFound()
  if (target.role.code === SYSTEM_ROLE_CODES.SUPER_ADMIN && !access.isSuperAdmin) {
    redirect('/admin/users')
  }

  return (
    <UserForm
      mode="edit"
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
      isSuperAdmin={access.isSuperAdmin}
      currentUserId={access.userId}
      currentShopId={access.shopId}
      initialUser={{
        id: target.id,
        name: target.name,
        email: target.email,
        roleId: target.roleId,
        shopId: target.shopId,
        shopName: target.shop.name,
        isActive: target.isActive,
      }}
    />
  )
}
