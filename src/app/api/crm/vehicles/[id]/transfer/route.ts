import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { transferVehicleOwner } from '@/features/crm/customer.service'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await requireApiPermission([PERMISSIONS.CRM_VEHICLES_MANAGE, PERMISSIONS.CRM_CUSTOMERS_MANAGE])
  if (!authResult.ok) return authResult.response
  const { id } = await params
  const { toMemberId, note } = await req.json()
  if (!toMemberId) return NextResponse.json({ error: 'toMemberId required' }, { status: 422 })
  const rootShopId = await getRootShopId(authResult.access.shopId)
  try {
    const vehicle = await prisma.$transaction((tx) => transferVehicleOwner(tx, { rootShopId, vehicleId: id, toMemberId, actorId: authResult.access.userId, note }))
    return NextResponse.json(vehicle)
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'โอนรถไม่สำเร็จ' }, { status: e?.status || 422 })
  }
}
