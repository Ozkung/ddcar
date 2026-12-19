import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

export async function GET(req: NextRequest) {
  const authResult = await requireApiPermission([PERMISSIONS.MEMBERS_VIEW, PERMISSIONS.JOBS_CREATE])
  if (!authResult.ok) return authResult.response

  const rootShopId = await getRootShopId(authResult.access.shopId)
  const search = req.nextUrl.searchParams.get('search')?.trim() ?? ''

  const members = await prisma.member.findMany({
    where: {
      rootShopId,
      isActive: true,
      ...(search ? { phone: { contains: search } } : {}),
    },
    select: { id: true, name: true, phone: true, pointsBalance: true, tier: true },
    orderBy: { createdAt: 'desc' },
    take: 20,
  })

  return NextResponse.json(members)
}

export async function POST(req: NextRequest) {
  const authResult = await requireApiPermission([PERMISSIONS.MEMBERS_VIEW, PERMISSIONS.JOBS_CREATE])
  if (!authResult.ok) return authResult.response

  const { name, phone } = await req.json()
  if (!name?.trim() || !phone?.trim()) {
    return NextResponse.json({ error: 'กรุณากรอกชื่อและเบอร์โทร' }, { status: 422 })
  }

  const rootShopId = await getRootShopId(authResult.access.shopId)

  const existing = await prisma.member.findUnique({
    where: { rootShopId_phone: { rootShopId, phone: phone.trim() } },
  })
  if (existing) {
    return NextResponse.json({ error: 'เบอร์โทรนี้เป็นสมาชิกอยู่แล้ว' }, { status: 409 })
  }

  let member
  try {
    member = await prisma.member.create({
      data: { rootShopId, name: name.trim(), phone: phone.trim() },
      select: { id: true, name: true, phone: true, pointsBalance: true, tier: true },
    })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return NextResponse.json({ error: 'เบอร์โทรนี้เป็นสมาชิกอยู่แล้ว' }, { status: 409 })
    }
    throw err
  }

  return NextResponse.json(member, { status: 201 })
}
