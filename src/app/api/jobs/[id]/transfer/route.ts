import { prisma } from '@/lib/prisma'
import { createJobTransfer, resolveJobTransfer } from '@/features/jobs/job-transfer.service'
import { businessResponse } from '@/features/shared/http'
import { NextRequest } from 'next/server'
import { hasPermission, PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.JOBS_TRANSFER)
    if (!authResult.ok) return authResult.response
    const { shopId, userId } = authResult.access

    const body = await req.json().catch(() => null)
    if (!body) return Response.json({ error: 'ข้อมูลคำขอไม่ถูกต้อง' }, { status: 400 })

    const { toShopId, note } = body
    const transfer = await createJobTransfer(id, shopId, toShopId, userId, note)
    return Response.json(transfer, { status: 201 })
  } catch (error) {
    return businessResponse(error)
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission([PERMISSIONS.JOBS_INCOMING_MANAGE, PERMISSIONS.JOBS_TRANSFER])
    if (!authResult.ok) return authResult.response
    const access = authResult.access
    const { shopId, isSuperAdmin, userId } = access

    const job = await prisma.job.findUnique({
      where: { id },
      include: { transfer: true },
    })
    if (!job?.transfer) return Response.json({ error: 'ไม่พบ transfer' }, { status: 404 })
    const transfer = job.transfer

    const body = await req.json().catch(() => null)
    if (!body) return Response.json({ error: 'ข้อมูลคำขอไม่ถูกต้อง' }, { status: 400 })
    const { action } = body as { action: string }

    if (action === 'accept' || action === 'reject') {
      if (transfer.toShopId !== shopId || !hasPermission(access, PERMISSIONS.JOBS_INCOMING_MANAGE)) {
        return Response.json({ error: 'ไม่มีสิทธิ์ดำเนินการ' }, { status: 403 })
      }
    } else if (action === 'cancel') {
      if ((transfer.fromShopId !== shopId && !isSuperAdmin) || !hasPermission(access, PERMISSIONS.JOBS_TRANSFER)) {
        return Response.json({ error: 'ไม่มีสิทธิ์ดำเนินการ' }, { status: 403 })
      }
    } else {
      return Response.json({ error: 'Invalid action' }, { status: 422 })
    }
    await resolveJobTransfer(id, action, userId)
    return Response.json({ ok: true })
  } catch (err) {
    return businessResponse(err)
  }
}
