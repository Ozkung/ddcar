import { NextRequest, NextResponse } from 'next/server'
import { adjustStock } from '@/features/stock/stock-adjust.service'
import { businessResponse } from '@/features/shared/http'
import { moneyResponse } from '@/features/shared/money'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'


/* ─── POST /api/stock/[id]/adjust ────────────────────────────────────────────── */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.STOCK_MANAGE)
    if (!authResult.ok) return authResult.response

    const { shopId, userId } = authResult.access

    const { delta, reason } = await req.json()
    return moneyResponse(await adjustStock({ id, shopId, delta: Number(delta), reason, userId }))
  } catch (error) {
    return businessResponse(error)
  }
}
