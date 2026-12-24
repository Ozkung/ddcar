import { moneyResponse } from '@/features/shared/money'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { updateJob } from '@/features/jobs/job.service'
import { businessResponse } from '@/features/shared/http'
import { hasPermission, PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

/* ─── GET /api/jobs/[id] ─────────────────────────────────────────────────── */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.JOBS_VIEW)
    if (!authResult.ok) return authResult.response

    const { shopId } = authResult.access

    const job = await prisma.job.findFirst({
      where: {
        id,
        OR: [
          { shopId },
          { transfer: { toShopId: shopId, status: 'ACCEPTED' } },
        ],
      },
      include: {
        images: { select: { id: true, filename: true } },
        jobParts: {
          where: { quantity: { gt: 0 } },
          include: {
            stockItem: { select: { id: true, name: true, category: true, unit: true } },
          },
        },
        transfer: {
          include: {
            fromShop: { select: { name: true, refCode: true } },
            toShop:   { select: { name: true, refCode: true } },
          },
        },
      },
    })
    if (!job) return moneyResponse({ error: 'ไม่พบข้อมูล' }, { status: 404 })

    return moneyResponse(job)
  } catch (err) {
    console.error('[GET /api/jobs/[id]]', err)
    return moneyResponse({ error: 'เกิดข้อผิดพลาดในระบบ' }, { status: 500 })
  }
}

/* ─── PATCH /api/jobs/[id] ───────────────────────────────────────────────── */
// Handles full update (edit page) and partial update (status-only).
// Status transitions trigger stock deduction logic:
//   อยู่ระหว่างดำเนินการ (none → reserved): soft-reserve parts
//   ส่งมอบและเก็บเงินแล้ว (reserved → deducted): hard-deduct parts
//   ยกเลิกรายการแล้ว (reserved → none): release soft reserve
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission([PERMISSIONS.JOBS_EDIT_ANY, PERMISSIONS.JOBS_EDIT_OWN])
    if (!authResult.ok) return authResult.response
    const access = authResult.access
    const { shopId, userId } = access

    // Try to find as the job's owning shop first
    let existing = await prisma.job.findFirst({
      where: { id, shopId },
      include: { jobParts: true, transfer: true },
    })

    let isDestinationShop = false
    if (!existing) {
      // Check if this is an accepted transfer where we are the destination
      existing = await prisma.job.findFirst({
        where: {
          id,
          transfer: { toShopId: shopId, status: 'ACCEPTED' },
        },
        include: { jobParts: true, transfer: true },
      })
      if (existing) isDestinationShop = true
    }

    if (!existing) return moneyResponse({ error: 'Job not found' }, { status: 404 })

    // Source shop: cannot edit once the transfer is ACCEPTED
    const isSourceShop = existing.shopId === shopId
    if (isSourceShop && existing.transfer?.status === 'ACCEPTED') {
      return moneyResponse({ error: 'งานถูกโอนออกแล้ว ไม่สามารถแก้ไขได้' }, { status: 403 })
    }

    const canEditAny = hasPermission(access, PERMISSIONS.JOBS_EDIT_ANY)
    const canEditOwn = hasPermission(access, PERMISSIONS.JOBS_EDIT_OWN)

    // Destination shop: requires jobs.edit_any
    if (isDestinationShop && !canEditAny) {
      return moneyResponse({ error: 'ไม่มีสิทธิ์ดำเนินการ' }, { status: 403 })
    }

    // Source shop: requires jobs.edit_any or (jobs.edit_own and owner)
    if (!isDestinationShop && !canEditAny && !(canEditOwn && existing.createdBy === userId)) {
      return moneyResponse({ error: 'ไม่มีสิทธิ์ดำเนินการ' }, { status: 403 })
    }

    const body = await req.json()

    if (isDestinationShop) {
      const readonlyFields = ['date', 'time', 'customerName', 'phone', 'licensePlate', 'odometer', 'symptoms', 'notes', 'cause', 'totalPrice', 'assignedTo']
      if (readonlyFields.some(field => field in body)) return moneyResponse({ error: 'ไม่สามารถแก้ไขข้อมูลใบงานต้นทาง' }, { status: 403 })
    }
    // The edit form may include unchanged parts after stock has been reserved.
    if (existing.stockStatus !== 'none') delete body.parts
    const { getRootShopId } = await import('@/lib/shopHierarchy')
    const rootShopId = await getRootShopId(shopId)
    const updated = await updateJob(id, body, shopId, userId, rootShopId)
    return moneyResponse(updated)
  } catch (error) {
    return businessResponse(error)
  }
}

