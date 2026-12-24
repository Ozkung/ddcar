import { NextRequest, NextResponse } from 'next/server'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { mergeMembers } from '@/features/crm/merge.service'
import { businessResponse } from '@/features/shared/http'

export async function POST(req: NextRequest) {
  const authResult = await requireApiPermission(PERMISSIONS.CRM_CUSTOMERS_MANAGE)
  if (!authResult.ok) return authResult.response
  try {
    const body = await req.json().catch(() => ({}))
    const targetId = String(body.targetId || '').trim()
    const sourceId = String(body.sourceId || '').trim()
    if (!targetId || !sourceId) return NextResponse.json({ error: 'กรุณาเลือกสมาชิกที่ต้องการรวม' }, { status: 422 })
    const rootShopId = await getRootShopId(authResult.access.shopId)
    return NextResponse.json(await mergeMembers({ rootShopId, targetId, sourceId, actorId: authResult.access.userId }))
  } catch (error) {
    return businessResponse(error)
  }
}
