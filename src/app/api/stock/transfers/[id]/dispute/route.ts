import { disputeStockTransfer } from '@/features/stock/stock-transfer.service'
import { businessResponse } from '@/features/shared/http'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.STOCK_VIEW)
    if (!authResult.ok) return authResult.response

    const { shopId, userId } = authResult.access

    const transfer = await prisma.stockTransfer.findUnique({ where: { id } })
    if (!transfer) return Response.json({ error: 'ไม่พบข้อมูล' }, { status: 404 })

    if (transfer.toShopId !== shopId) {
      return Response.json({ error: 'เฉพาะปลายทางเท่านั้นที่ร้องขอได้' }, { status: 403 })
    }
    if (transfer.status !== 'IN_TRANSIT') {
      return Response.json({ error: 'ร้องขอได้เฉพาะสถานะ IN_TRANSIT เท่านั้น' }, { status: 422 })
    }

    const body = await req.json()
    const { message } = body
    if (!message?.trim()) {
      return Response.json({ error: 'กรุณาระบุรายละเอียด' }, { status: 422 })
    }

    await disputeStockTransfer(id, String(message).trim(), userId)

    return Response.json({ ok: true })
  } catch (err) {
    return businessResponse(err)
  }
}
