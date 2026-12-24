import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { businessResponse } from '@/features/shared/http'
import { softDeleteCrmEntity } from '@/features/crm/sales.service'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await requireApiPermission([PERMISSIONS.CRM_CUSTOMERS_VIEW, PERMISSIONS.CRM_VEHICLES_MANAGE, PERMISSIONS.JOBS_CREATE])
  if (!authResult.ok) return authResult.response
  const { id } = await params
  const rootShopId = await getRootShopId(authResult.access.shopId)
  const vehicle = await prisma.vehicle.findFirst({
    where: { id, rootShopId, deletedAt: null },
    include: {
      currentOwner: { select: { id: true, name: true, phone: true } },
      owners: { where: { deletedAt: null }, orderBy: { fromAt: 'desc' }, include: { member: { select: { id: true, name: true, phone: true } } } },
    },
  })
  if (!vehicle) return NextResponse.json({ error: 'ไม่พบรถ' }, { status: 404 })
  return NextResponse.json(vehicle)
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await requireApiPermission(PERMISSIONS.CRM_VEHICLES_MANAGE)
  if (!authResult.ok) return authResult.response
  try {
    const { id } = await params
    const rootShopId = await getRootShopId(authResult.access.shopId)
    const found = await prisma.vehicle.findFirst({ where: { id, rootShopId, deletedAt: null }, select: { id: true } })
    if (!found) return NextResponse.json({ error: 'ไม่พบรถ' }, { status: 404 })
    return NextResponse.json(await softDeleteCrmEntity('vehicle', id, authResult.access.userId))
  } catch (error) {
    return businessResponse(error)
  }
}
