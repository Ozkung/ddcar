import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import type { Role } from '@prisma/client'

const REWARD_ADMIN_ROLES: Role[] = ['SUPER_ADMIN', 'SHOP_ADMIN']

export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const rootShopId = await getRootShopId(session.user.shopId)
  const rewards = await prisma.reward.findMany({
    where: { rootShopId },
    orderBy: { createdAt: 'asc' },
  })
  return NextResponse.json(rewards)
}

export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!REWARD_ADMIN_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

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

  const rootShopId = await getRootShopId(session.user.shopId)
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
