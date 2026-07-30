import { auth } from '@/auth'
import { redirect, notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { MemberDetail } from './MemberDetail'

export default async function MemberDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await auth()
  if (!session) redirect('/login')

  const rootShopId = await getRootShopId(session.user.shopId)
  const member = await prisma.member.findFirst({
    where: { id, rootShopId },
    include: {
      transactions: { orderBy: { createdAt: 'desc' }, take: 50 },
      jobs: {
        select: { id: true, jobNo: true, date: true, totalPrice: true, status: true, licensePlate: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      },
    },
  })
  if (!member) notFound()

  const canManagePoints = ['SUPER_ADMIN', 'SHOP_ADMIN', 'LEAD_TECH'].includes(session.user.role)

  return <MemberDetail member={member} canManagePoints={canManagePoints} />
}
