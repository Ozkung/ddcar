import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const authResult = await requireApiPermission(PERMISSIONS.REWARDS_MANAGE)
  if (!authResult.ok) return authResult.response

  const rootShopId = await getRootShopId(authResult.access.shopId)
  const existing = await prisma.reward.findFirst({ where: { id, rootShopId } })
  if (!existing) return NextResponse.json({ error: 'ไม่พบข้อมูล' }, { status: 404 })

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
  const authResult = await requireApiPermission(PERMISSIONS.REWARDS_MANAGE)
  if (!authResult.ok) return authResult.response

  const rootShopId = await getRootShopId(authResult.access.shopId)
  const existing = await prisma.reward.findFirst({ where: { id, rootShopId } })
  if (!existing) return NextResponse.json({ error: 'ไม่พบข้อมูล' }, { status: 404 })

  await prisma.reward.update({ where: { id }, data: { isActive: false } })
  return NextResponse.json({ success: true })
}
