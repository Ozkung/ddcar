import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const rootShopId = await getRootShopId(session.user.shopId)

  const member = await prisma.member.findFirst({
    where: { id, rootShopId },
    include: {
      transactions: { orderBy: { createdAt: 'desc' }, take: 50 },
      jobs: {
        select: { id: true, jobNo: true, date: true, totalPrice: true, status: true, licensePlate: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      },
    },
  })
  if (!member) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  return NextResponse.json(member)
}
