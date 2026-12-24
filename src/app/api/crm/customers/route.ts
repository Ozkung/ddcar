import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { normalizePhone } from '@/lib/normalize'

export async function GET(req: NextRequest) {
  const authResult = await requireApiPermission([PERMISSIONS.CRM_CUSTOMERS_VIEW, PERMISSIONS.MEMBERS_VIEW])
  if (!authResult.ok) return authResult.response
  const rootShopId = await getRootShopId(authResult.access.shopId)
  const search = req.nextUrl.searchParams.get('search')?.trim() ?? ''
  const phoneNorm = normalizePhone(search)
  const members = await prisma.member.findMany({
    where: {
      rootShopId, deletedAt: null,
      ...(search ? { OR: [
        { name: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
        { email: { contains: search, mode: 'insensitive' } },
        ...(phoneNorm ? [{ phoneNorm: { contains: phoneNorm } }] : []),
      ] } : {}),
    },
    select: { id: true, name: true, phone: true, email: true, lineUserId: true, status: true, source: true, pointsBalance: true, tier: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: 50,
  })
  return NextResponse.json(members)
}
