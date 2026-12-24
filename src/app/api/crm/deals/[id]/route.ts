import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { businessResponse } from '@/features/shared/http'
import { softDeleteCrmEntity, updateDeal } from '@/features/crm/sales.service'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await requireApiPermission([PERMISSIONS.CRM_SALES_VIEW, PERMISSIONS.CRM_CUSTOMERS_VIEW])
  if (!authResult.ok) return authResult.response
  const { id } = await params
  const rootShopId = await getRootShopId(authResult.access.shopId)
  const deal = await prisma.deal.findFirst({
    where: { id, rootShopId, deletedAt: null },
    include: {
      member: { select: { id: true, name: true } },
      vehicle: { select: { id: true, plateRaw: true, vin: true } },
      lead: { select: { id: true, title: true } },
      quotations: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' } },
    },
  })
  if (!deal) return NextResponse.json({ error: 'ไม่พบ Deal' }, { status: 404 })
  return NextResponse.json(deal)
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await requireApiPermission(PERMISSIONS.CRM_SALES_MANAGE)
  if (!authResult.ok) return authResult.response
  try {
    const { id } = await params
    const body = await req.json()
    const rootShopId = await getRootShopId(authResult.access.shopId)
    return NextResponse.json(await updateDeal(id, body, rootShopId, authResult.access.userId))
  } catch (error) {
    return businessResponse(error)
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await requireApiPermission(PERMISSIONS.CRM_SALES_MANAGE)
  if (!authResult.ok) return authResult.response
  try {
    const { id } = await params
    const rootShopId = await getRootShopId(authResult.access.shopId)
    const found = await prisma.deal.findFirst({ where: { id, rootShopId, deletedAt: null }, select: { id: true } })
    if (!found) return NextResponse.json({ error: 'ไม่พบ Deal' }, { status: 404 })
    return NextResponse.json(await softDeleteCrmEntity('deal', id, authResult.access.userId))
  } catch (error) {
    return businessResponse(error)
  }
}
