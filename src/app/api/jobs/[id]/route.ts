import { moneyResponse } from '@/features/shared/money'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { isClosedStatus } from '@/features/jobs/job-status'
import { updateJob } from '@/features/jobs/job.service'
import { businessResponse } from '@/features/shared/http'
import { hasPermission, PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { getRootShopId } from '@/lib/shopHierarchy'

/** True when the submitted parts match what the job already holds. */
function partsUnchanged(submitted: unknown, current: { stockItemId: string; quantity: number }[]): boolean {
  if (!Array.isArray(submitted) || submitted.length !== current.length) return false
  const existing = new Map(current.map(p => [p.stockItemId, p.quantity]))
  return submitted.every(part =>
    part && typeof part.stockItemId === 'string' && existing.get(part.stockItemId) === part.quantity)
}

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

    // Status history. CrmActivity.createdBy is a bare user id, so resolve names
    // here rather than leaking ids to the client.
    const rows = await prisma.crmActivity.findMany({
      where: { jobId: id, type: 'STATUS_CHANGE', deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: { id: true, createdAt: true, body: true, meta: true, createdBy: true },
    })
    const actorIds = [...new Set(rows.map(r => r.createdBy).filter((v): v is string => Boolean(v)))]
    const actors = actorIds.length
      ? await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } })
      : []
    const nameOf = new Map(actors.map(a => [a.id, a.name]))
    const activities = rows.map(r => ({
      id: r.id, createdAt: r.createdAt, body: r.body, meta: r.meta,
      actorName: r.createdBy ? nameOf.get(r.createdBy) ?? 'ไม่ทราบชื่อ' : 'ระบบ',
    }))

    return moneyResponse({ ...job, activities })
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

    // Editing a job and moving it along its lifecycle are separate grants. Only
    // an actual change counts: the edit form always posts the current status.
    // On a closed job the status can only go backwards, which the full
    // closed-edit grant covers on its own.
    const canEditClosedFull = hasPermission(access, PERMISSIONS.JOBS_EDIT_CLOSED_FULL)
    const statusChanges = 'status' in body && body.status !== existing.status
    const closedReopen = isClosedStatus(existing.status) && canEditClosedFull
    if (statusChanges && !closedReopen && !hasPermission(access, PERMISSIONS.JOBS_CHANGE_STATUS)) {
      return moneyResponse({ error: 'ไม่มีสิทธิ์เปลี่ยนสถานะใบงาน' }, { status: 403 })
    }

    if (isDestinationShop) {
      const readonlyFields = ['date', 'time', 'customerName', 'phone', 'licensePlate', 'odometer', 'symptoms', 'notes', 'cause', 'totalPrice', 'assignedTo']
      if (readonlyFields.some(field => field in body)) return moneyResponse({ error: 'ไม่สามารถแก้ไขข้อมูลใบงานต้นทาง' }, { status: 403 })
    }
    // The edit form resubmits the existing parts even when the user did not
    // touch them. Drop that no-op so stock-locked jobs still save, but leave a
    // real change in place for the service to reject with an explanation
    // instead of silently discarding it.
    if (existing.stockStatus !== 'none' && 'parts' in body && partsUnchanged(body.parts, existing.jobParts)) {
      delete body.parts
    }
    const rootShopId = await getRootShopId(shopId)
    const updated = await updateJob(id, body, shopId, userId, rootShopId, {
      canEditClosed: canEditClosedFull || hasPermission(access, PERMISSIONS.JOBS_EDIT_CLOSED),
      canEditClosedFull,
    })
    return moneyResponse(updated)
  } catch (error) {
    return businessResponse(error)
  }
}

