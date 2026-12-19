import { transferPoints } from '@/features/members/points.service'
import { businessResponse } from '@/features/shared/http'
import { NextRequest } from 'next/server'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

export async function POST(req: NextRequest) {
  const authResult = await requireApiPermission(PERMISSIONS.MEMBERS_MANAGE_POINTS)
  if (!authResult.ok) return authResult.response

  try {
    const { fromMemberId, toMemberId, points } = await req.json()
    const rootShopId = await getRootShopId(authResult.access.shopId)
    return Response.json(await transferPoints({ fromId: fromMemberId, toId: toMemberId, amount: Number(points), rootShopId, userId: authResult.access.userId }))
  } catch (error) {
    return businessResponse(error)
  }
}
