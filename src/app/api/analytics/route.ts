import { NextResponse } from 'next/server'
import { getAnalytics } from '@/features/analytics/analytics.service'
import { businessResponse } from '@/features/shared/http'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

export async function GET(request: Request) {
  const authResult = await requireApiPermission(PERMISSIONS.ANALYTICS_VIEW)
  if (!authResult.ok) return authResult.response
  const { searchParams } = new URL(request.url)
  try {
    return NextResponse.json(await getAnalytics(authResult.access.shopId, searchParams.get('dateFrom') || '', searchParams.get('dateTo') || ''))
  } catch (error) {
    return businessResponse(error)
  }
}
