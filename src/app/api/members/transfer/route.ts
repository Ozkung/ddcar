import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { tierForBalance } from '@/lib/membership'
import type { Role } from '@prisma/client'

const TRANSFER_ROLES: Role[] = ['SUPER_ADMIN', 'SHOP_ADMIN', 'LEAD_TECH']

export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!TRANSFER_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { fromMemberId, toMemberId, points } = await req.json()
  const amount = Number(points)
  if (!fromMemberId || !toMemberId || fromMemberId === toMemberId) {
    return NextResponse.json({ error: 'กรุณาเลือกสมาชิกต้นทางและปลายทางให้ถูกต้อง' }, { status: 422 })
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: 'กรุณาระบุจำนวนแต้มที่มากกว่า 0' }, { status: 422 })
  }

  const rootShopId = await getRootShopId(session.user.shopId)
  const [fromMember, toMember] = await Promise.all([
    prisma.member.findFirst({ where: { id: fromMemberId, rootShopId } }),
    prisma.member.findFirst({ where: { id: toMemberId, rootShopId } }),
  ])
  if (!fromMember || !toMember) {
    return NextResponse.json({ error: 'ไม่พบสมาชิก' }, { status: 404 })
  }
  if (fromMember.pointsBalance < amount) {
    return NextResponse.json({ error: 'แต้มคงเหลือของสมาชิกต้นทางไม่พอ' }, { status: 422 })
  }

  const fromNewBalance = fromMember.pointsBalance - amount
  const toNewBalance = toMember.pointsBalance + amount

  const result = await prisma.$transaction(async (tx) => {
    await tx.pointTransaction.create({
      data: {
        memberId: fromMemberId, type: 'TRANSFER_OUT', points: -amount,
        balanceAfter: fromNewBalance, relatedMemberId: toMemberId, createdBy: session.user.id,
      },
    })
    await tx.pointTransaction.create({
      data: {
        memberId: toMemberId, type: 'TRANSFER_IN', points: amount,
        balanceAfter: toNewBalance, relatedMemberId: fromMemberId, createdBy: session.user.id,
      },
    })
    const from = await tx.member.update({
      where: { id: fromMemberId },
      data: { pointsBalance: fromNewBalance, tier: tierForBalance(fromNewBalance) },
      select: { id: true, pointsBalance: true, tier: true },
    })
    const to = await tx.member.update({
      where: { id: toMemberId },
      data: { pointsBalance: toNewBalance, tier: tierForBalance(toNewBalance) },
      select: { id: true, pointsBalance: true, tier: true },
    })
    return { from, to }
  })

  return NextResponse.json(result)
}
