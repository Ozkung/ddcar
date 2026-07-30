import { auth } from '@/auth'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { MembersTable } from './MembersTable'

export default async function MembersPage() {
  const session = await auth()
  if (!session) redirect('/login')

  const rootShopId = await getRootShopId(session.user.shopId)
  const members = await prisma.member.findMany({
    where: { rootShopId, isActive: true },
    select: { id: true, name: true, phone: true, pointsBalance: true, tier: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  })

  return <MembersTable members={members} />
}
