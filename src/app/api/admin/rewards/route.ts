import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

export async function GET() {
  const authResult = await requireApiPermission([PERMISSIONS.MEMBERS_VIEW, PERMISSIONS.REWARDS_MANAGE])
  if (!authResult.ok) return authResult.response

  const rootShopId = await getRootShopId(authResult.access.shopId)
  const rewards = await prisma.reward.findMany({
    where: { rootShopId },
    orderBy: { createdAt: 'asc' },
  })
  return NextResponse.json(rewards)
}

export async function POST(req: NextRequest) {
  const authResult = await requireApiPermission(PERMISSIONS.REWARDS_MANAGE)
  if (!authResult.ok) return authResult.response

  const { name, description, pointsCost, stock } = await req.json()
  const parsedPointsCost = Number(pointsCost)
  if (!name?.trim() || !pointsCost || !Number.isFinite(parsedPointsCost) || parsedPointsCost <= 0) {
    return NextResponse.json({ error: 'กรุณากรอกชื่อและคะแนนที่ต้องใช้แลก' }, { status: 422 })
  }

  let parsedStock: number | null = null
  if (stock !== undefined && stock !== null && stock !== '') {
    parsedStock = Number(stock)
    if (!Number.isFinite(parsedStock)) {
      return NextResponse.json({ error: 'จำนวนคงเหลือไม่ถูกต้อง' }, { status: 422 })
    }
  }

  const rootShopId = await getRootShopId(authResult.access.shopId)
  const reward = await prisma.reward.create({
    data: {
      rootShopId,
      name: name.trim(),
      description: description ? String(description) : null,
      pointsCost: parsedPointsCost,
      stock: parsedStock,
    },
  })
  return NextResponse.json(reward, { status: 201 })
}
