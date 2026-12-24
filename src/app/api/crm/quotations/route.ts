import { NextRequest, NextResponse } from 'next/server'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { businessResponse } from '@/features/shared/http'
import { createQuotation, listQuotations } from '@/features/crm/sales.service'

export async function GET(req: NextRequest) {
  const authResult = await requireApiPermission([PERMISSIONS.CRM_SALES_VIEW, PERMISSIONS.CRM_CUSTOMERS_VIEW])
  if (!authResult.ok) return authResult.response
  const rootShopId = await getRootShopId(authResult.access.shopId)
  const q = req.nextUrl.searchParams
  return NextResponse.json(await listQuotations(rootShopId, q.get('memberId'), q.get('status')))
}

export async function POST(req: NextRequest) {
  const authResult = await requireApiPermission(PERMISSIONS.CRM_QUOTATIONS_MANAGE)
  if (!authResult.ok) return authResult.response
  try {
    const body = await req.json()
    const rootShopId = await getRootShopId(authResult.access.shopId)
    return NextResponse.json(await createQuotation(body, rootShopId, authResult.access.userId), { status: 201 })
  } catch (error) {
    return businessResponse(error)
  }
}
