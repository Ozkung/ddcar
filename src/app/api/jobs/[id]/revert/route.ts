import { NextRequest } from 'next/server'
import { moneyResponse } from '@/features/shared/money'
import { businessResponse } from '@/features/shared/http'
import { revertJobStatus } from '@/features/jobs/job.service'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { getRootShopId } from '@/lib/shopHierarchy'

/**
 * Reopens a closed job. Kept apart from PATCH, whose status changes only ever
 * move forward, so the forward-only rule there stays simple and this path can
 * demand its own permission and a reason.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.JOBS_REVERT_STATUS)
    if (!authResult.ok) return authResult.response
    const { shopId, userId } = authResult.access

    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') return moneyResponse({ error: 'ข้อมูลคำขอไม่ถูกต้อง' }, { status: 400 })

    const rootShopId = await getRootShopId(shopId)
    const updated = await revertJobStatus(id, body, shopId, userId, rootShopId)
    return moneyResponse(updated)
  } catch (error) {
    return businessResponse(error)
  }
}
