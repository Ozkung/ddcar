import { moneyResponse } from '@/features/shared/money'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

/* ─── GET /api/stock ────────────────────────────────────────────────────────── */
export async function GET(req: NextRequest) {
  try {
    const authResult = await requireApiPermission([PERMISSIONS.STOCK_VIEW, PERMISSIONS.JOBS_CREATE, PERMISSIONS.JOBS_EDIT_OWN, PERMISSIONS.JOBS_EDIT_ANY])
    if (!authResult.ok) return authResult.response

    const { shopId } = authResult.access
    const available = req.nextUrl.searchParams.get('available') === 'true'

    const items = await prisma.stockItem.findMany({
      where: { shopId },
      orderBy: { name: 'asc' },
    })

    const result = items.map(i => ({ ...i, availableQty: i.quantity - i.reserved }))
    return moneyResponse(available ? result.filter(i => i.availableQty > 0) : result)
  } catch (err) {
    console.error('[GET /api/stock]', err)
    return moneyResponse({ error: 'Internal server error' }, { status: 500 })
  }
}

/* ─── POST /api/stock ───────────────────────────────────────────────────────── */
export async function POST(req: NextRequest) {
  try {
    const authResult = await requireApiPermission(PERMISSIONS.STOCK_MANAGE)
    if (!authResult.ok) return authResult.response

    const { shopId } = authResult.access

    const body = await req.json()
    const { name, category, unit, quantity, costPrice, supplierPhone, warrantyStart, warrantyEnd } = body

    if (!name?.trim() || !category?.trim() || !unit?.trim() || !Number.isFinite(Number(quantity)) || !Number.isFinite(Number(costPrice))) {
      return moneyResponse({ error: 'กรุณากรอกข้อมูลให้ครบ' }, { status: 422 })
    }

    const item = await prisma.stockItem.create({
      data: {
        shopId,
        name: String(name).trim(),
        category: String(category).trim(),
        unit: String(unit).trim(),
        quantity: Number(quantity),
        costPrice: Number(costPrice),
        supplierPhone: supplierPhone ? String(supplierPhone).trim() : null,
        warrantyStart: warrantyStart ? new Date(warrantyStart) : null,
        warrantyEnd: warrantyEnd ? new Date(warrantyEnd) : null,
      },
    })

    return moneyResponse(item, { status: 201 })
  } catch (err) {
    console.error('[POST /api/stock]', err)
    return moneyResponse({ error: 'Internal server error' }, { status: 500 })
  }
}
