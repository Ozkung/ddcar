import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'
import { MembersTable } from './MembersTable'

export default async function MembersPage() {
  const access = await requirePagePermission(PERMISSIONS.MEMBERS_VIEW)

  const rootShopId = await getRootShopId(access.shopId)
  const members = await prisma.member.findMany({
    where: { rootShopId, isActive: true },
    select: { id: true, name: true, phone: true, pointsBalance: true, tier: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  })

  return <MembersTable members={members} />
}
