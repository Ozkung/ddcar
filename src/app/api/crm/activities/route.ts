import { NextRequest, NextResponse } from 'next/server'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { businessResponse } from '@/features/shared/http'
import { createActivity, listActivities } from '@/features/crm/sales.service'

export async function GET(req: NextRequest) {
  const authResult = await requireApiPermission([PERMISSIONS.CRM_CUSTOMERS_VIEW, PERMISSIONS.CRM_SALES_VIEW])
  if (!authResult.ok) return authResult.response
  const rootShopId = await getRootShopId(authResult.access.shopId)
  const q = req.nextUrl.searchParams
  const activities = await listActivities(rootShopId, {
    memberId: q.get('memberId'),
    vehicleId: q.get('vehicleId'),
    leadId: q.get('leadId'),
    dealId: q.get('dealId'),
  })
  return NextResponse.json(activities)
}

export async function POST(req: NextRequest) {
  const authResult = await requireApiPermission([PERMISSIONS.CRM_CUSTOMERS_MANAGE, PERMISSIONS.CRM_SALES_MANAGE])
  if (!authResult.ok) return authResult.response
  try {
    const body = await req.json()
    const rootShopId = await getRootShopId(authResult.access.shopId)
    return NextResponse.json(await createActivity(body, rootShopId, authResult.access.userId), { status: 201 })
  } catch (error) {
    return businessResponse(error)
  }
}
