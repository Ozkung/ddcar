import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { businessResponse } from '@/features/shared/http'
import { softDeleteCrmEntity } from '@/features/crm/sales.service'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await requireApiPermission([PERMISSIONS.CRM_CUSTOMERS_VIEW, PERMISSIONS.MEMBERS_VIEW])
  if (!authResult.ok) return authResult.response
  const { id } = await params
  const rootShopId = await getRootShopId(authResult.access.shopId)
  const member = await prisma.member.findFirst({
    where: { id, rootShopId, deletedAt: null },
    select: {
      id: true, name: true, firstName: true, lastName: true, phone: true, email: true,
      lineUserId: true, status: true, source: true, pointsBalance: true, tier: true,
      createdAt: true, updatedAt: true,
    },
  })
  if (!member) return NextResponse.json({ error: 'ไม่พบลูกค้า' }, { status: 404 })

  const [vehicles, leads, deals, quotations, activities, jobs, transactions] = await Promise.all([
    prisma.vehicle.findMany({
      where: { rootShopId, deletedAt: null, owners: { some: { memberId: id, deletedAt: null } } },
      include: { currentOwner: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.lead.findMany({ where: { rootShopId, memberId: id, deletedAt: null }, orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.deal.findMany({ where: { rootShopId, memberId: id, deletedAt: null }, orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.quotation.findMany({ where: { rootShopId, memberId: id, deletedAt: null }, orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.crmActivity.findMany({ where: { rootShopId, memberId: id, deletedAt: null }, orderBy: { createdAt: 'desc' }, take: 100 }),
    prisma.job.findMany({
      where: { memberId: id, OR: [{ shopId: rootShopId }, { shop: { parentId: rootShopId } }] },
      select: { id: true, jobNo: true, date: true, status: true, totalPrice: true, licensePlate: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    prisma.pointTransaction.findMany({
      where: { memberId: id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
  ])
  return NextResponse.json({ member, vehicles, leads, deals, quotations, activities, jobs, transactions })
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await requireApiPermission(PERMISSIONS.CRM_CUSTOMERS_MANAGE)
  if (!authResult.ok) return authResult.response
  const { id } = await params
  try {
    const rootShopId = await getRootShopId(authResult.access.shopId)
    const found = await prisma.member.findFirst({ where: { id, rootShopId, deletedAt: null }, select: { id: true } })
    if (!found) return NextResponse.json({ error: 'ไม่พบลูกค้า' }, { status: 404 })
    return NextResponse.json(await softDeleteCrmEntity('member', id, authResult.access.userId))
  } catch (error) {
    return businessResponse(error)
  }
}
