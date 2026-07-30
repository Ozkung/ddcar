import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { tierForBalance } from '@/lib/membership'
import type { Role } from '@prisma/client'

const POINT_ADJUST_ROLES: Role[] = ['SUPER_ADMIN', 'SHOP_ADMIN', 'LEAD_TECH']

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!POINT_ADJUST_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { points, note } = await req.json()
  const delta = Number(points)
  if (!Number.isFinite(delta) || delta === 0) {
    return NextResponse.json({ error: 'กรุณาระบุจำนวนแต้มที่ไม่เป็นศูนย์' }, { status: 422 })
  }

  const rootShopId = await getRootShopId(session.user.shopId)
  const member = await prisma.member.findFirst({ where: { id, rootShopId } })
  if (!member) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const newBalance = member.pointsBalance + delta
  if (newBalance < 0) {
    return NextResponse.json({ error: 'แต้มคงเหลือจะติดลบ ไม่สามารถปรับได้' }, { status: 422 })
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.pointTransaction.create({
      data: {
        memberId: id,
        type: 'ADJUST',
        points: delta,
        balanceAfter: newBalance,
        note: note ? String(note) : null,
        createdBy: session.user.id,
      },
    })
    return tx.member.update({
      where: { id },
      data: { pointsBalance: newBalance, tier: tierForBalance(newBalance) },
      select: { id: true, pointsBalance: true, tier: true },
    })
  })

  return NextResponse.json(updated)
}
