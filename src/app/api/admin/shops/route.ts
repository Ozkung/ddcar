import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { generateRefCode } from '@/lib/refCode'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

export async function GET() {
  const authResult = await requireApiPermission(PERMISSIONS.SHOPS_MANAGE)
  if (!authResult.ok) return authResult.response

  const { isSuperAdmin, shopId } = authResult.access
  const where = isSuperAdmin
    ? {}
    : { OR: [{ id: shopId }, { parentId: shopId }] }

  const shops = await prisma.shop.findMany({
    where,
    include: { _count: { select: { users: true } }, parent: { select: { name: true } } },
    orderBy: { createdAt: 'asc' },
  })

  return Response.json(shops)
}

export async function POST(req: NextRequest) {
  const authResult = await requireApiPermission(PERMISSIONS.SHOPS_MANAGE)
  if (!authResult.ok) return authResult.response

  const { isSuperAdmin, shopId } = authResult.access

  const body = await req.json()
  const { name, parentId } = body

  if (!name?.trim()) {
    return Response.json({ error: 'ชื่อร้านจำเป็น' }, { status: 422 })
  }

  // SUPER_ADMIN can create main shops and branches
  // SHOP_ADMIN can only create branches of their own shop
  let resolvedParentId: string | null = null
  if (!isSuperAdmin) {
    resolvedParentId = shopId // always their own shop
  } else if (parentId) {
    resolvedParentId = parentId
  }

  const refCode = await generateRefCode()
  const shop = await prisma.shop.create({
    data: { name: name.trim(), refCode, parentId: resolvedParentId },
  })

  return Response.json(shop, { status: 201 })
}
