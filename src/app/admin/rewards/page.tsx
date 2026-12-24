import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'
import { RewardsTable } from './RewardsTable'

export default async function RewardsPage() {
  const access = await requirePagePermission(PERMISSIONS.REWARDS_MANAGE, '/admin/crm/customers')

  const rootShopId = await getRootShopId(access.shopId)
  const rewards = await prisma.reward.findMany({
    where: { rootShopId },
    orderBy: { createdAt: 'asc' },
  })

  return <RewardsTable rewards={rewards} />
}
