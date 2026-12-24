import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { businessResponse } from '@/features/shared/http'
import { softDeleteCrmEntity, updateQuotation } from '@/features/crm/sales.service'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await requireApiPermission([PERMISSIONS.CRM_SALES_VIEW, PERMISSIONS.CRM_CUSTOMERS_VIEW])
  if (!authResult.ok) return authResult.response
  const { id } = await params
  const rootShopId = await getRootShopId(authResult.access.shopId)
  const quotation = await prisma.quotation.findFirst({
    where: { id, rootShopId, deletedAt: null },
    include: {
      member: { select: { id: true, name: true, phone: true } },
      vehicle: { select: { id: true, plateRaw: true, vin: true, vehicleKey: true } },
      deal: { select: { id: true, title: true } },
      items: { where: { deletedAt: null }, orderBy: { id: 'asc' } },
    },
  })
  if (!quotation) return NextResponse.json({ error: 'ไม่พบใบเสนอราคา' }, { status: 404 })
  return NextResponse.json(quotation)
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await requireApiPermission(PERMISSIONS.CRM_QUOTATIONS_MANAGE)
  if (!authResult.ok) return authResult.response
  try {
    const { id } = await params
    const body = await req.json()
    const rootShopId = await getRootShopId(authResult.access.shopId)
    return NextResponse.json(await updateQuotation(id, body, rootShopId, authResult.access.userId))
  } catch (error) {
    return businessResponse(error)
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await requireApiPermission(PERMISSIONS.CRM_QUOTATIONS_MANAGE)
  if (!authResult.ok) return authResult.response
  try {
    const { id } = await params
    const rootShopId = await getRootShopId(authResult.access.shopId)
    const found = await prisma.quotation.findFirst({ where: { id, rootShopId, deletedAt: null }, select: { id: true } })
    if (!found) return NextResponse.json({ error: 'ไม่พบใบเสนอราคา' }, { status: 404 })
    return NextResponse.json(await softDeleteCrmEntity('quotation', id, authResult.access.userId))
  } catch (error) {
    return businessResponse(error)
  }
}
