import { createStockTransfer } from '@/features/stock/stock-transfer.service'
import { businessResponse } from '@/features/shared/http'
import { moneyResponse } from '@/features/shared/money'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

export async function GET(req: NextRequest) {
  try {
    const authResult = await requireApiPermission(PERMISSIONS.STOCK_VIEW)
    if (!authResult.ok) return authResult.response

    const { shopId } = authResult.access

    const type = req.nextUrl.searchParams.get('type') || undefined

    const transfers = await prisma.stockTransfer.findMany({
      where: {
        OR: [{ fromShopId: shopId }, { toShopId: shopId }],
        ...(type ? { type } : {}),
      },
      include: {
        fromShop: { select: { name: true } },
        toShop:   { select: { name: true } },
        items:    { include: { stockItem: { select: { name: true, unit: true } } } },
        disputes: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
    })

    return moneyResponse(transfers)
  } catch (err) {
    console.error('[GET /api/stock/transfers]', err)
    return moneyResponse({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await requireApiPermission(PERMISSIONS.STOCK_MANAGE)
    if (!authResult.ok) return authResult.response

    const { shopId, userId } = authResult.access

    const body = await req.json().catch(() => null)
    if (!body) return moneyResponse({ error: 'Invalid request body' }, { status: 400 })

    const { toShopId, deliveryDate, note, items, type = 'BRANCH', unitPrice } = body

    if (!deliveryDate) return moneyResponse({ error: 'กรุณาระบุวันที่ส่งถึง' }, { status: 422 })
    const deliveryDateObj = new Date(deliveryDate)
    const transfer = await createStockTransfer({
      fromShopId: shopId, toShopId, deliveryDate: deliveryDateObj, type, note,
      unitPrice: type === 'PARTNER_SALE' ? Number(unitPrice) : null, userId, items,
    })
    return moneyResponse(transfer, { status: 201 })
  } catch (err) {
    return businessResponse(err)
  }
}
