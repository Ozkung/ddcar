import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

export async function PATCH(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.PARTNERS_MANAGE)
    if (!authResult.ok) return authResult.response

    const { isSuperAdmin, shopId } = authResult.access

    const record = await prisma.shopPartner.findUnique({ where: { id } })
    if (!record) return Response.json({ error: 'ไม่พบข้อมูล' }, { status: 404 })

    // Must be the target (or SUPER_ADMIN) to accept
    if (!isSuperAdmin && record.partnerId !== shopId) {
      return Response.json({ error: 'ไม่พบข้อมูล' }, { status: 404 })
    }
    if (record.status !== 'PENDING') {
      return Response.json({ error: 'รับได้เฉพาะคำขอที่ยังรออยู่ (PENDING) เท่านั้น' }, { status: 422 })
    }

    // Accept: re-check inside transaction to prevent double-accept TOCTOU
    await prisma.$transaction(async (tx) => {
      const fresh = await tx.shopPartner.findUnique({ where: { id: record.id } })
      if (!fresh || fresh.status !== 'PENDING') return
      await tx.shopPartner.update({ where: { id: record.id }, data: { status: 'ACCEPTED' } })
      await tx.shopPartner.upsert({
        where: { shopId_partnerId: { shopId: record.partnerId, partnerId: record.shopId } },
        create: { shopId: record.partnerId, partnerId: record.shopId, status: 'ACCEPTED' },
        update: { status: 'ACCEPTED' },
      })
    })

    return Response.json({ ok: true })
  } catch (err: unknown) {
    const e = err as { code?: string }
    if (e.code === 'P2002') return Response.json({ ok: true }) // already accepted concurrently
    console.error('[PATCH /api/admin/partners/[id]]', err)
    return Response.json({ error: 'เกิดข้อผิดพลาดในระบบ' }, { status: 500 })
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.PARTNERS_MANAGE)
    if (!authResult.ok) return authResult.response

    const { isSuperAdmin, shopId } = authResult.access

    const record = await prisma.shopPartner.findUnique({ where: { id } })
    if (!record) return Response.json({ error: 'ไม่พบข้อมูล' }, { status: 404 })

    // Must belong to the relationship (or SUPER_ADMIN)
    if (!isSuperAdmin && record.shopId !== shopId && record.partnerId !== shopId) {
      return Response.json({ error: 'ไม่พบข้อมูล' }, { status: 404 })
    }

    // Delete both directions atomically
    await prisma.$transaction([
      prisma.shopPartner.update({ where: { id: record.id }, data: { status: 'INACTIVE' } }),
      prisma.shopPartner.updateMany({
        where: { shopId: record.partnerId, partnerId: record.shopId },
        data: { status: 'INACTIVE' },
      }),
    ])

    return Response.json({ ok: true })
  } catch (err) {
    console.error('[DELETE /api/admin/partners/[id]]', err)
    return Response.json({ error: 'เกิดข้อผิดพลาดในระบบ' }, { status: 500 })
  }
}
