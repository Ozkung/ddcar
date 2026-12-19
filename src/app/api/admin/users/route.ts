import { NextRequest } from 'next/server'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/prisma'
import { businessResponse } from '@/features/shared/http'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission, resolveAssignableRole } from '@/features/rbac/rbac.service'

export async function GET(req: NextRequest) {
  try {
    const authResult = await requireApiPermission(PERMISSIONS.USERS_VIEW)
    if (!authResult.ok) return authResult.response
    const { isSuperAdmin, shopId } = authResult.access

    const filterShopId = isSuperAdmin
      ? (req.nextUrl.searchParams.get('shopId') ?? undefined)
      : shopId

    const users = await prisma.user.findMany({
      where: filterShopId ? { shopId: filterShopId } : {},
      select: {
        id: true,
        name: true,
        email: true,
        isActive: true,
        shopId: true,
        shop: { select: { name: true } },
        roleId: true,
        role: { select: { id: true, code: true, name: true, color: true, isSystem: true, loginScope: true } },
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    })

    return Response.json(users)
  } catch (error) {
    return businessResponse(error)
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await requireApiPermission(PERMISSIONS.USERS_MANAGE)
    if (!authResult.ok) return authResult.response
    const actor = authResult.access

    const body = await req.json().catch(() => null)
    if (!body) return Response.json({ error: 'Invalid request body' }, { status: 400 })
    const { name, email, password, roleId, shopId: targetShopId } = body

    if (!name?.trim() || !email?.trim() || !password || !roleId) {
      return Response.json({ error: 'กรุณากรอกข้อมูลให้ครบ' }, { status: 422 })
    }
    if (String(password).length < 8) {
      return Response.json({ error: 'Password ต้องมีอย่างน้อย 8 ตัวอักษร' }, { status: 422 })
    }

    // SUPER_ADMIN can create users in any shop; others are locked to their own shop
    const resolvedShopId = (actor.isSuperAdmin && targetShopId) ? String(targetShopId) : actor.shopId
    const shop = await prisma.shop.findUnique({ where: { id: resolvedShopId }, select: { id: true } })
    if (!shop) return Response.json({ error: 'ไม่พบร้านที่เลือก' }, { status: 404 })

    const role = await resolveAssignableRole(String(roleId), resolvedShopId, actor)

    const normalizedEmail = String(email).trim().toLowerCase()
    const existing = await prisma.user.findUnique({
      where: { email_shopId: { email: normalizedEmail, shopId: resolvedShopId } },
    })
    if (existing) {
      return Response.json({ error: 'Email นี้ถูกใช้แล้วในร้านนี้' }, { status: 409 })
    }

    const hashedPassword = await bcrypt.hash(String(password), 12)
    const user = await prisma.user.create({
      data: {
        name: String(name).trim(),
        email: normalizedEmail,
        password: hashedPassword,
        roleId: role.id,
        shopId: resolvedShopId,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        isActive: true,
        shopId: true,
        shop: { select: { name: true } },
        roleId: true,
        role: { select: { id: true, code: true, name: true, color: true, isSystem: true, loginScope: true } },
        createdAt: true,
      },
    })

    return Response.json(user, { status: 201 })
  } catch (error) {
    return businessResponse(error)
  }
}
