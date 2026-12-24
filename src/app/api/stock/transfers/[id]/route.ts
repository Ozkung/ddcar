import { approveStockTransfer, finishStockTransfer, rejectStockTransfer } from '@/features/stock/stock-transfer.service'
import { businessResponse } from '@/features/shared/http'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { hasPermission, PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.STOCK_VIEW)
    if (!authResult.ok) return authResult.response
    const access = authResult.access
    const { isSuperAdmin, shopId, userId } = access

    const transfer = await prisma.stockTransfer.findUnique({
      where: { id },
      include: { items: { include: { stockItem: true } } },
    })
    if (!transfer) return Response.json({ error: 'ไม่พบข้อมูล' }, { status: 404 })

    if (transfer.fromShopId !== shopId && transfer.toShopId !== shopId) {
      return Response.json({ error: 'ไม่พบข้อมูล' }, { status: 404 })
    }

    const body = await req.json().catch(() => null)
    if (!body) return Response.json({ error: 'ข้อมูลคำขอไม่ถูกต้อง' }, { status: 400 })
    const { status } = body

    const canManageStock = hasPermission(access, PERMISSIONS.STOCK_MANAGE)
    if (status === 'IN_TRANSIT' || status === 'REJECTED') {
      if (transfer.toShopId !== shopId || !canManageStock) {
        return Response.json({ error: 'ไม่มีสิทธิ์ดำเนินการ' }, { status: 403 })
      }
      if (status === 'IN_TRANSIT') await approveStockTransfer(id, userId)
      else await rejectStockTransfer(id)
    } else if (status === 'DELIVERED') {
      // Confirming receipt moves real inventory on both sides, so it needs the
      // same stock.manage the other transitions require.
      if (transfer.toShopId !== shopId || !canManageStock) {
        return Response.json({ error: 'ไม่มีสิทธิ์ดำเนินการ' }, { status: 403 })
      }
      await finishStockTransfer(id, 'DELIVERED', userId)
    } else if (status === 'CANCELLED') {
      if (!canManageStock || (transfer.fromShopId !== shopId && !isSuperAdmin)) {
        return Response.json({ error: 'ไม่มีสิทธิ์ดำเนินการ' }, { status: 403 })
      }
      await finishStockTransfer(id, 'CANCELLED', userId)
    } else {
      return Response.json({ error: 'สถานะไม่ถูกต้อง' }, { status: 422 })
    }
    return Response.json({ ok: true })
  } catch (error) {
    return businessResponse(error)
  }
}
