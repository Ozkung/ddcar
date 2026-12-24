import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { normalizePhone } from '@/lib/normalize'

export async function GET(req: NextRequest) {
  const authResult = await requireApiPermission([PERMISSIONS.MEMBERS_VIEW, PERMISSIONS.JOBS_CREATE])
  if (!authResult.ok) return authResult.response

  const rootShopId = await getRootShopId(authResult.access.shopId)
  const search = req.nextUrl.searchParams.get('search')?.trim() ?? ''
  const phoneNorm = normalizePhone(search)

  const members = await prisma.member.findMany({
    where: {
      rootShopId,
      isActive: true,
      deletedAt: null,
      ...(search ? {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { phone: { contains: search } },
          ...(phoneNorm ? [{ phoneNorm: { contains: phoneNorm } }] : []),
        ],
      } : {}),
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

  const { name, phone, email, lineUserId } = await req.json()
  if (!name?.trim() || !phone?.trim()) {
    return NextResponse.json({ error: 'กรุณากรอกชื่อและเบอร์โทร' }, { status: 422 })
  }

  const rootShopId = await getRootShopId(authResult.access.shopId)
  const phoneNorm = normalizePhone(phone)
  const emailNorm = email?.trim() ? email.trim().toLowerCase() : null

  if (phoneNorm) {
    const existing = await prisma.member.findFirst({ where: { rootShopId, phoneNorm, deletedAt: null } })
    if (existing) {
      return NextResponse.json({ error: 'เบอร์นี้มีสมาชิกอยู่แล้ว', memberId: existing.id }, { status: 409 })
    }
  }

  try {
    const member = await prisma.member.create({
      data: {
        rootShopId,
        name: name.trim(),
        phone: phone.trim(),
        phoneNorm,
        email: email?.trim() || null,
        emailNorm,
        lineUserId: lineUserId?.trim() || null,
        source: 'WALK_IN',
        status: 'ACTIVE',
      },
      select: { id: true, name: true, phone: true, pointsBalance: true, tier: true },
    })
    return NextResponse.json(member, { status: 201 })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return NextResponse.json({ error: 'ข้อมูลซ้ำ (เบอร์/LINE/รหัส)' }, { status: 409 })
    }
    throw err
  }
}
