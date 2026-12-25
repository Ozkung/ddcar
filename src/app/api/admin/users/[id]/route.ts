import { NextRequest } from 'next/server'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/prisma'
import { businessResponse } from '@/features/shared/http'
import { PERMISSIONS, SYSTEM_ROLE_CODES } from '@/features/rbac/permissions'
import { requireApiPermission, resolveAssignableRole } from '@/features/rbac/rbac.service'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.USERS_VIEW)
    if (!authResult.ok) return authResult.response
    const { isSuperAdmin, shopId } = authResult.access

    const user = await prisma.user.findFirst({
      where: isSuperAdmin ? { id } : { id, shopId },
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
    if (!user) return Response.json({ error: 'ไม่พบผู้ใช้' }, { status: 404 })
    return Response.json(user)
  } catch (error) {
    return businessResponse(error)
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.USERS_MANAGE)
    if (!authResult.ok) return authResult.response
    const actor = authResult.access

    const scopeFilter = actor.isSuperAdmin ? { id } : { id, shopId: actor.shopId }
    const target = await prisma.user.findFirst({
      where: scopeFilter,
      include: { role: { select: { code: true } } },
    })
    if (!target) return Response.json({ error: 'ไม่พบผู้ใช้' }, { status: 404 })
    if (target.role.code === SYSTEM_ROLE_CODES.SUPER_ADMIN && !actor.isSuperAdmin) {
      return Response.json({ error: 'ไม่มีสิทธิ์ดำเนินการ' }, { status: 403 })
    }

    const body = await req.json().catch(() => null)
    if (!body) return Response.json({ error: 'ข้อมูลคำขอไม่ถูกต้อง' }, { status: 400 })

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: Record<string, any> = {}

    if ('name' in body) {
      const name = String(body.name ?? '').trim()
      if (!name) return Response.json({ error: 'กรุณาระบุชื่อผู้ใช้' }, { status: 422 })
      data.name = name
    }
    if ('roleId' in body && body.roleId) {
      const role = await resolveAssignableRole(String(body.roleId), target.shopId, actor)
      data.roleId = role.id
    }
    if ('isActive' in body) {
      if (id === actor.userId && !body.isActive) {
        return Response.json({ error: 'ไม่สามารถปิดใช้งานบัญชีตัวเองได้' }, { status: 400 })
      }
      data.isActive = Boolean(body.isActive)
    }
    if ('password' in body && body.password) {
      if (String(body.password).length < 8) {
        return Response.json({ error: 'Password ต้องมีอย่างน้อย 8 ตัวอักษร' }, { status: 422 })
      }
      data.password = await bcrypt.hash(String(body.password), 12)
      // An admin-driven reset must also end that user's open sessions.
      data.sessionVersion = { increment: 1 }
    }

    if (Object.keys(data).length === 0) {
      return Response.json({ error: 'ไม่มีข้อมูลให้อัพเดท' }, { status: 422 })
    }

    const updated = await prisma.user.update({
      where: { id },
      data,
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

    return Response.json(updated)
  } catch (error) {
    return businessResponse(error)
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.USERS_MANAGE)
    if (!authResult.ok) return authResult.response
    const actor = authResult.access

    if (id === actor.userId) {
      return Response.json({ error: 'ไม่สามารถลบตัวเองได้' }, { status: 400 })
    }

    const scopeFilter = actor.isSuperAdmin ? { id } : { id, shopId: actor.shopId }
    const target = await prisma.user.findFirst({
      where: scopeFilter,
      include: { role: { select: { code: true } } },
    })
    if (!target) return Response.json({ error: 'ไม่พบผู้ใช้' }, { status: 404 })
    if (target.role.code === SYSTEM_ROLE_CODES.SUPER_ADMIN && !actor.isSuperAdmin) {
      return Response.json({ error: 'ไม่มีสิทธิ์ดำเนินการ' }, { status: 403 })
    }

    // Soft delete, but release the e-mail: the unique index is (email, shopId),
    // so leaving it in place meant the address could never be used again in
    // this shop. The original is kept in the suffix for the audit trail.
    const releasedEmail = `${target.email}#deleted-${Date.now()}`
    await prisma.user.update({
      where: { id },
      data: { isActive: false, email: releasedEmail, sessionVersion: { increment: 1 } },
    })
    return Response.json({ ok: true })
  } catch (error) {
    return businessResponse(error)
  }
}
