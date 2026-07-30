import { auth } from '@/auth'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { RewardsTable } from './RewardsTable'

export default async function RewardsPage() {
  const session = await auth()
  if (!session) redirect('/login')
  if (!['SUPER_ADMIN', 'SHOP_ADMIN'].includes(session.user.role)) redirect('/admin/members')

  const rootShopId = await getRootShopId(session.user.shopId)
  const rewards = await prisma.reward.findMany({
    where: { rootShopId },
    orderBy: { createdAt: 'asc' },
  })

  return <RewardsTable rewards={rewards} />
}
