import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import type { Role } from '@prisma/client'

const REWARD_ADMIN_ROLES: Role[] = ['SUPER_ADMIN', 'SHOP_ADMIN']

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!REWARD_ADMIN_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const rootShopId = await getRootShopId(session.user.shopId)
  const existing = await prisma.reward.findFirst({ where: { id, rootShopId } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data: Record<string, any> = {}
  if ('name'        in body) data.name        = String(body.name).trim()
  if ('description' in body) data.description = body.description ? String(body.description) : null
  if ('pointsCost'  in body) {
    const parsed = Number(body.pointsCost)
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return NextResponse.json({ error: 'คะแนนที่ต้องใช้แลกต้องมากกว่า 0' }, { status: 422 })
    }
    data.pointsCost = parsed
  }
  if ('stock' in body) {
    if (body.stock === null || body.stock === '') {
      data.stock = null
    } else {
      const parsed = Number(body.stock)
      if (!Number.isFinite(parsed)) {
        return NextResponse.json({ error: 'จำนวนคงเหลือไม่ถูกต้อง' }, { status: 422 })
      }
      data.stock = parsed
    }
  }
  if ('isActive'    in body) data.isActive    = Boolean(body.isActive)

  const reward = await prisma.reward.update({ where: { id }, data })
  return NextResponse.json(reward)
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!REWARD_ADMIN_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const rootShopId = await getRootShopId(session.user.shopId)
  const existing = await prisma.reward.findFirst({ where: { id, rootShopId } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  await prisma.reward.update({ where: { id }, data: { isActive: false } })
  return NextResponse.json({ success: true })
}
