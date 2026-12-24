import { moneyResponse } from '@/features/shared/money'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const authResult = await requireApiPermission(PERMISSIONS.MEMBERS_VIEW)
  if (!authResult.ok) return authResult.response

  const rootShopId = await getRootShopId(authResult.access.shopId)

  const member = await prisma.member.findFirst({
    where: { id, rootShopId, deletedAt: null },
    include: {
      transactions: { orderBy: { createdAt: 'desc' }, take: 50 },
      jobs: {
        select: { id: true, jobNo: true, date: true, totalPrice: true, status: true, licensePlate: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      },
    },
  })
  if (!member) return moneyResponse({ error: 'ไม่พบข้อมูล' }, { status: 404 })

  return moneyResponse(member)
}

