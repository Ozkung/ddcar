import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { MemberDetail } from '@/features/members/components/MemberDetail'
import { hasPermission, PERMISSIONS } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'

export default async function MemberDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const access = await requirePagePermission(PERMISSIONS.MEMBERS_VIEW)

  const rootShopId = await getRootShopId(access.shopId)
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

  const canManagePoints = hasPermission(access, PERMISSIONS.MEMBERS_MANAGE_POINTS)

  return <MemberDetail member={{ ...member, jobs: member.jobs.map(job => ({ ...job, totalPrice: Number(job.totalPrice) })) }} canManagePoints={canManagePoints} />
}
