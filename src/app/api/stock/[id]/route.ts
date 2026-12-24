import { moneyResponse } from '@/features/shared/money'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

/* ─── GET /api/stock/[id] ────────────────────────────────────────────────────── */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.STOCK_VIEW)
    if (!authResult.ok) return authResult.response

    const { shopId } = authResult.access

    const item = await prisma.stockItem.findFirst({
      where: { id, shopId },
      include: {
        adjustLogs: { orderBy: { createdAt: 'desc' }, take: 50 },
      },
    })
    if (!item) return moneyResponse({ error: 'ไม่พบข้อมูล' }, { status: 404 })

    return moneyResponse({ ...item, availableQty: item.quantity - item.reserved })
  } catch (err) {
    console.error('[GET /api/stock/[id]]', err)
    return moneyResponse({ error: 'เกิดข้อผิดพลาดในระบบ' }, { status: 500 })
  }
}

/* ─── PATCH /api/stock/[id] ──────────────────────────────────────────────────── */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.STOCK_MANAGE)
    if (!authResult.ok) return authResult.response

    const { shopId } = authResult.access

    const existing = await prisma.stockItem.findFirst({ where: { id, shopId } })
    if (!existing) return moneyResponse({ error: 'ไม่พบข้อมูล' }, { status: 404 })

    const body = await req.json()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: Record<string, any> = {}

    if ('name'          in body) data.name          = String(body.name).trim()
    if ('category'      in body) data.category      = String(body.category).trim()
    if ('unit'          in body) data.unit          = String(body.unit).trim()
    if ('costPrice'     in body) {
      const n = Number(body.costPrice)
      if (!Number.isFinite(n)) return moneyResponse({ error: 'costPrice ต้องเป็นตัวเลข' }, { status: 422 })
      data.costPrice = n
    }
    if ('supplierPhone' in body) data.supplierPhone = body.supplierPhone || null
    if ('warrantyStart' in body) data.warrantyStart = body.warrantyStart ? new Date(body.warrantyStart) : null
    if ('warrantyEnd'   in body) data.warrantyEnd   = body.warrantyEnd   ? new Date(body.warrantyEnd)   : null

    if (Object.keys(data).length === 0) {
      return moneyResponse({ error: 'No fields to update' }, { status: 422 })
    }

    const updated = await prisma.stockItem.update({ where: { id: id }, data })
    return moneyResponse(updated)
  } catch (err) {
    console.error('[PATCH /api/stock/[id]]', err)
    return moneyResponse({ error: 'เกิดข้อผิดพลาดในระบบ' }, { status: 500 })
  }
}
