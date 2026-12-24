import { NextResponse } from 'next/server'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { listDuplicateCandidates } from '@/features/crm/merge.service'
import { businessResponse } from '@/features/shared/http'

export async function GET() {
  const authResult = await requireApiPermission(PERMISSIONS.CRM_CUSTOMERS_MANAGE)
  if (!authResult.ok) return authResult.response
  try {
    const rootShopId = await getRootShopId(authResult.access.shopId)
    return NextResponse.json(await listDuplicateCandidates(rootShopId))
  } catch (error) {
    return businessResponse(error)
  }
}
