import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { tierForBalance } from '@/lib/membership'
import type { Role } from '@prisma/client'

const REDEEM_ROLES: Role[] = ['SUPER_ADMIN', 'SHOP_ADMIN', 'LEAD_TECH']

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!REDEEM_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { rewardId } = await req.json()
  if (!rewardId) return NextResponse.json({ error: 'กรุณาเลือกของรางวัล' }, { status: 422 })

  const rootShopId = await getRootShopId(session.user.shopId)
  const [member, reward] = await Promise.all([
    prisma.member.findFirst({ where: { id, rootShopId } }),
    prisma.reward.findFirst({ where: { id: rewardId, rootShopId, isActive: true } }),
  ])
  if (!member) return NextResponse.json({ error: 'ไม่พบสมาชิก' }, { status: 404 })
  if (!reward) return NextResponse.json({ error: 'ไม่พบของรางวัลนี้' }, { status: 404 })
  if (member.pointsBalance < reward.pointsCost) {
    return NextResponse.json({ error: 'แต้มคงเหลือไม่พอสำหรับแลกของรางวัลนี้' }, { status: 422 })
  }
  if (reward.stock !== null && reward.stock <= 0) {
    return NextResponse.json({ error: 'ของรางวัลนี้หมดแล้ว' }, { status: 422 })
  }

  const newBalance = member.pointsBalance - reward.pointsCost

  const updated = await prisma.$transaction(async (tx) => {
    const redemption = await tx.rewardRedemption.create({
      data: {
        memberId: id, rewardId: reward.id,
        pointsCost: reward.pointsCost, redeemedBy: session.user.id,
      },
    })
    await tx.pointTransaction.create({
      data: {
        memberId: id, type: 'REDEEM', points: -reward.pointsCost,
        balanceAfter: newBalance, rewardRedemptionId: redemption.id, createdBy: session.user.id,
      },
    })
    if (reward.stock !== null) {
      await tx.reward.update({ where: { id: reward.id }, data: { stock: reward.stock - 1 } })
    }
    return tx.member.update({
      where: { id },
      data: { pointsBalance: newBalance, tier: tierForBalance(newBalance) },
      select: { id: true, pointsBalance: true, tier: true },
    })
  })

  return NextResponse.json(updated)
}
