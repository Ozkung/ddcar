import { prisma } from '@/lib/prisma'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'
import { ShopsTable } from './ShopsTable'

export default async function ShopsPage() {
  const access = await requirePagePermission(PERMISSIONS.SHOPS_MANAGE)

  const where = access.isSuperAdmin
    ? {}
    : { OR: [{ id: access.shopId }, { parentId: access.shopId }] }

  const shops = await prisma.shop.findMany({
    where,
    include: { _count: { select: { users: true } }, parent: { select: { name: true } } },
    orderBy: { createdAt: 'asc' },
  })

  return <ShopsTable shops={shops} isSuperAdmin={access.isSuperAdmin} />
}
