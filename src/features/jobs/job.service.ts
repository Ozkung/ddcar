import { Prisma } from '@prisma/client'
import { nextJobNumber } from './job-number'
import { BusinessError, runTransaction, type Transaction } from '@/features/shared/transactions'
import { applyJobStock, validateParts } from '@/features/stock/job-stock.service'
import { earnJobPoints, relevelJobPoints, reverseJobPoints } from '@/features/members/points.service'
import { canRevert, canTransition, closedJobViolations, isClosedStatus, isJobStatus, JOB_STATUS, stockActionFor } from './job-status'
import { assertVehicleReadyForJob, upsertVehicleForMember } from '@/features/crm/customer.service'
import { normalizePhone, normalizePlate } from '@/lib/normalize'

type JobFields = {
  date?: string; time?: string; customerName?: string; phone?: string; licensePlate?: string; vin?: string | null
  odometer?: number; symptoms?: string[]; notes?: string | null; cause?: string
  totalPrice?: number; status?: string; assignedTo?: string | null; memberId?: string | null; vehicleId?: string | null; parts?: unknown
  /** With status = cancelled: the parts were already fitted, so deduct them rather than release the reservation. */
  partsConsumed?: boolean
  /** With a status change on a closed job (jobs.edit_closed_full): why it is being reopened. */
  revertReason?: string
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

/** Longest accepted value per free-text column. */
const TEXT_LIMITS = {
  customerName: 200,
  phone: 30,
  licensePlate: 20,
  cause: 2000,
  notes: 5000,
} as const

const MAX_SYMPTOMS = 50
const MAX_SYMPTOM_LENGTH = 200

function validateFields(input: JobFields) {
  if (input.status !== undefined && !isJobStatus(input.status)) throw new BusinessError('สถานะงานไม่ถูกต้อง')
  // `date` and `time` are plain strings in the database and are filtered and
  // sorted as strings, so a malformed value silently falls out of every report.
  // createJob used to get this for free from nextJobNumber; updateJob did not.
  if (input.date !== undefined && !DATE_RE.test(input.date)) throw new BusinessError('รูปแบบวันที่ไม่ถูกต้อง (YYYY-MM-DD)')
  if (input.time !== undefined && !TIME_RE.test(input.time)) throw new BusinessError('รูปแบบเวลาไม่ถูกต้อง (HH:mm)')
  for (const [field, max] of Object.entries(TEXT_LIMITS)) {
    const value = (input as Record<string, unknown>)[field]
    if (value === undefined || value === null) continue
    if (typeof value !== 'string' || value.length > max) {
      throw new BusinessError(`ข้อมูล "${field}" ไม่ถูกต้องหรือยาวเกิน ${max} ตัวอักษร`)
    }
  }
  if (input.symptoms !== undefined) {
    if (!Array.isArray(input.symptoms) || input.symptoms.length > MAX_SYMPTOMS ||
      input.symptoms.some(s => typeof s !== 'string' || s.length > MAX_SYMPTOM_LENGTH)) {
      throw new BusinessError('รายการอาการไม่ถูกต้อง')
    }
  }
  if (input.totalPrice !== undefined && (!Number.isFinite(input.totalPrice) || input.totalPrice < 0 ||
    new Prisma.Decimal(input.totalPrice).decimalPlaces() > 2 || input.totalPrice > 999999999999.99)) {
    throw new BusinessError('ราคารวมไม่ถูกต้อง (ทศนิยมไม่เกิน 2 ตำแหน่ง)')
  }
  if (input.odometer !== undefined && (!Number.isSafeInteger(input.odometer) || input.odometer < 0)) throw new BusinessError('เลขไมล์ไม่ถูกต้อง')
  if (input.partsConsumed !== undefined && typeof input.partsConsumed !== 'boolean') throw new BusinessError('ค่า partsConsumed ไม่ถูกต้อง')
}

const PRICED_STATUSES = new Set<string>([JOB_STATUS.approved, JOB_STATUS.inProgress, JOB_STATUS.completed, JOB_STATUS.delivered])

/** A job may only be handed to an active user of the shop that owns it. */
async function assertAssignableUser(tx: Transaction, assignedTo: string | null | undefined, shopId: string) {
  if (!assignedTo) return
  const user = await tx.user.findFirst({
    where: { id: assignedTo, shopId, isActive: true },
    select: { id: true },
  })
  if (!user) throw new BusinessError('ไม่พบช่างที่เลือกในร้านนี้')
}

async function resolveVehicleForJob(tx: Transaction, input: { rootShopId: string; memberId?: string | null; vehicleId?: string | null; licensePlate?: string; vin?: string | null; actorId: string }) {
  if (input.vehicleId) {
    return assertVehicleReadyForJob(tx, input.rootShopId, input.vehicleId)
  }
  const plateNorm = normalizePlate(input.licensePlate)
  if (!plateNorm) return null
  const found = await tx.vehicle.findFirst({ where: { rootShopId: input.rootShopId, plateNorm, deletedAt: null } })
  if (found) {
    if (found.identityType !== 'REAL_VIN' || !found.vinNorm) return found
    return found
  }
  if (input.memberId) {
    return upsertVehicleForMember(tx, { rootShopId: input.rootShopId, memberId: input.memberId, plateRaw: input.licensePlate || null, vin: input.vin || null, createdBy: input.actorId })
  }
  return null
}

export function createJob(input: JobFields, shopId: string, userId: string, rootShopId: string) {
  validateFields(input)
  if (!input.date || !input.time ||
    input.odometer === undefined || input.odometer === null ||
    !input.cause || input.totalPrice === undefined ||
    !input.status || ![JOB_STATUS.approved, JOB_STATUS.inProgress, JOB_STATUS.completed].includes(input.status as typeof JOB_STATUS.approved)) {
    throw new BusinessError('กรุณากรอกข้อมูลที่จำเป็นให้ครบ')
  }
  const fields = { ...input }
  const parts = validateParts(input.parts ?? [])
  return runTransaction(async tx => {
    const member = fields.memberId
      ? await tx.member.findFirst({ where: { id: fields.memberId, rootShopId, isActive: true, deletedAt: null } })
      : null
    if (fields.memberId && !member) {
      throw new BusinessError('ไม่พบสมาชิกที่เลือก')
    }
    await assertAssignableUser(tx, fields.assignedTo, shopId)
    const items = await tx.stockItem.findMany({ where: { shopId, id: { in: parts.map(p => p.stockItemId) } }, select: { id: true } })
    if (items.length !== parts.length) throw new BusinessError('ไม่พบรายการอะไหล่ที่เลือก')

    const resolvedVehicle = await resolveVehicleForJob(tx, { rootShopId, memberId: fields.memberId ?? null, vehicleId: fields.vehicleId ?? null, licensePlate: fields.licensePlate, vin: fields.vin ?? null, actorId: userId })
    if (PRICED_STATUSES.has(fields.status!) || (fields.totalPrice ?? 0) > 0) {
      if (!resolvedVehicle) throw new BusinessError('กรุณาเลือกรถของลูกค้า และกรอกเลขตัวถัง (VIN) ก่อนออกใบงาน/ใบราคา')
      await assertVehicleReadyForJob(tx, rootShopId, resolvedVehicle.id)
    }

    const jobNo = await nextJobNumber(tx, shopId, fields.date!)
    const reserve = stockActionFor(fields.status!, 'none') === 'reserve'
    const job = await tx.job.create({ data: {
      jobNo, shopId, createdBy: userId, date: fields.date!, time: fields.time!,
      customerName: member?.name || fields.customerName || '', phone: member?.phone || normalizePhone(fields.phone) || fields.phone || '', licensePlate: resolvedVehicle?.plateRaw || fields.licensePlate || '',
      odometer: fields.odometer!, symptoms: Array.isArray(fields.symptoms) ? fields.symptoms : [],
      notes: fields.notes || null, cause: fields.cause!, totalPrice: fields.totalPrice!, status: fields.status!,
      assignedTo: fields.assignedTo || null, memberId: fields.memberId || null, vehicleId: resolvedVehicle?.id ?? fields.vehicleId ?? null,
      stockStatus: reserve ? 'reserved' : 'none',
      jobParts: { create: parts },
    } })
    if (reserve) await applyJobStock(tx, 'reserve', parts, shopId, job.id, userId)
    return { id: job.id, jobNo: job.jobNo }
  })
}

export type UpdateJobOptions = {
  /** Caller holds jobs.edit_closed: text-only corrections on a closed job are allowed. */
  canEditClosed?: boolean
  /** Caller holds jobs.edit_closed_full: price, schedule, technician and a reasoned revert as well. */
  canEditClosedFull?: boolean
}

type JobRow = Prisma.JobGetPayload<{ include: { jobParts: true; transfer: true } }>
type Actor = { shopId: string; userId: string; rootShopId: string }
const jobInclude = { jobParts: { include: { stockItem: { select: { id: true, name: true, unit: true } } } } } as const

function revertReasonOf(raw: unknown): string {
  const reason = typeof raw === 'string' ? raw.trim() : ''
  if (!reason) throw new BusinessError('กรุณาระบุเหตุผลในการย้อนสถานะ', 422)
  if (reason.length > 500) throw new BusinessError('เหตุผลยาวเกิน 500 ตัวอักษร', 422)
  return reason
}

/**
 * Undoes what closing the job did and lines stock up with the target state.
 * Shared by the revert endpoint and the full closed-job edit; the caller writes
 * the returned status and stockStatus to the row.
 */
async function reopenJob(tx: Transaction, job: JobRow, toStatus: string, reason: string, actor: Actor) {
  const { shopId, userId, rootShopId } = actor
  if (!canRevert(job.status, toStatus)) throw new BusinessError('สถานะปลายทางไม่ถูกต้อง', 422)
  if (job.transfer && ['PENDING', 'ACCEPTED'].includes(job.transfer.status)) {
    throw new BusinessError('ใบงานที่โอนออกไปแล้วย้อนสถานะไม่ได้', 422)
  }

  const parts = job.jobParts.filter(p => p.quantity > 0)
  const from = job.status
  let stockStatus = job.stockStatus

  // Whatever closed the job may have deducted stock: a delivery always does, and
  // a cancellation does when the parts were marked as consumed. Bring it back.
  if (stockStatus === 'deducted' && parts.length) {
    await applyJobStock(tx, 'restore', parts, shopId, job.id, userId, 'revert')
    stockStatus = 'reserved'
  }
  if (from === JOB_STATUS.delivered && job.memberId) {
    await reverseJobPoints(tx, { jobId: job.id, memberId: job.memberId, userId, reason })
  }

  // Line the reservation up with what the target state would hold.
  const targetHoldsReservation = toStatus === JOB_STATUS.inProgress || toStatus === JOB_STATUS.completed
  if (targetHoldsReservation && stockStatus === 'none' && parts.length) {
    await applyJobStock(tx, 'reserve', parts, shopId, job.id, userId, 'revert')
    stockStatus = 'reserved'
  } else if (!targetHoldsReservation && stockStatus === 'reserved' && parts.length) {
    await applyJobStock(tx, 'release', parts, shopId, job.id, userId, 'revert')
    stockStatus = 'none'
  }

  await tx.crmActivity.create({ data: {
    rootShopId, jobId: job.id, memberId: job.memberId, type: 'STATUS_CHANGE', body: reason, createdBy: userId,
    meta: { kind: 'REVERT', from, to: toStatus },
  } })

  return { status: toStatus, stockStatus }
}

/**
 * Corrections on a delivered or cancelled job. Text is a plain update. With the
 * full grant two more things can move, each the way the ledger expects: a new
 * price on a delivered job re-levels the member's points to what the new total
 * earns, and a new status is a reasoned revert, not a transition. The generic
 * update path never runs here, so a settled job cannot re-enter the stock or
 * points flow by accident.
 */
async function editClosedJob(tx: Transaction, job: JobRow, input: JobFields, actor: Actor) {
  const { shopId, userId, rootShopId } = actor
  const statusChange = input.status !== undefined && input.status !== job.status
  const priceChange = input.totalPrice !== undefined && input.totalPrice !== Number(job.totalPrice)
  if (input.assignedTo !== undefined) await assertAssignableUser(tx, input.assignedTo, shopId)

  let reopened: { status: string; stockStatus: string } | null = null
  if (statusChange) {
    reopened = await reopenJob(tx, job, input.status!, revertReasonOf(input.revertReason), actor)
  } else if (priceChange && job.status === JOB_STATUS.delivered && job.memberId) {
    await relevelJobPoints(tx, {
      jobId: job.id, memberId: job.memberId, totalPrice: input.totalPrice!, userId,
      note: `แก้ราคาใบงานหลังส่งมอบ ${Number(job.totalPrice)} → ${input.totalPrice}`,
    })
  }
  if (priceChange) {
    await tx.crmActivity.create({ data: {
      rootShopId, jobId: job.id, memberId: job.memberId, type: 'STATUS_CHANGE', createdBy: userId,
      meta: { kind: 'PRICE_CHANGE', fromPrice: Number(job.totalPrice), toPrice: input.totalPrice },
    } })
  }

  return tx.job.update({
    where: { id: job.id },
    data: {
      ...(input.customerName !== undefined && { customerName: input.customerName }),
      ...(input.phone !== undefined && { phone: input.phone }),
      ...(input.licensePlate !== undefined && { licensePlate: input.licensePlate }),
      ...(input.odometer !== undefined && { odometer: input.odometer }),
      ...(input.symptoms !== undefined && { symptoms: input.symptoms }),
      ...(input.notes !== undefined && { notes: input.notes || null }),
      ...(input.cause !== undefined && { cause: input.cause }),
      ...(input.date !== undefined && { date: input.date }),
      ...(input.time !== undefined && { time: input.time }),
      ...(input.assignedTo !== undefined && { assignedTo: input.assignedTo || null }),
      ...(input.totalPrice !== undefined && { totalPrice: input.totalPrice }),
      ...(reopened ?? {}),
    },
    include: jobInclude,
  })
}

export function updateJob(id: string, input: JobFields, shopId: string, userId: string, rootShopId: string, options: UpdateJobOptions = {}) {
  validateFields(input)
  const parts = input.parts === undefined ? null : validateParts(input.parts)
  return runTransaction(async tx => {
    const job = await tx.job.findFirst({
      where: { id, OR: [{ shopId }, { transfer: { toShopId: shopId, status: 'ACCEPTED' } }] },
      include: { jobParts: true, transfer: true },
    })
    if (!job) throw new BusinessError('ไม่พบงาน', 404)
    if (job.shopId === shopId && job.transfer?.status === 'ACCEPTED') throw new BusinessError('งานถูกโอนไปแล้ว ไม่สามารถแก้ไขได้', 422)
    if (isClosedStatus(job.status)) {
      const full = options.canEditClosedFull === true
      if (!options.canEditClosed && !full) throw new BusinessError('ไม่สามารถแก้ไขงานที่ปิดแล้ว')
      const violations = closedJobViolations(input as Record<string, unknown>, { full })
      if (violations.length) {
        throw new BusinessError(full
          ? `ใบงานที่ปิดแล้วแก้รายการอะไหล่ สมาชิก และรถไม่ได้ (แก้ไม่ได้: ${violations.join(', ')})`
          : `ใบงานที่ปิดแล้วแก้ได้เฉพาะข้อมูลข้อความ (แก้ไม่ได้: ${violations.join(', ')})`, 422)
      }
      return editClosedJob(tx, job, input, { shopId, userId, rootShopId })
    }
    if (input.status && (!canTransition(job.status, input.status) || (input.status === JOB_STATUS.transferred && job.status !== JOB_STATUS.transferred))) {
      throw new BusinessError('เปลี่ยนสถานะงานไม่ถูกต้อง')
    }
    if (parts && job.stockStatus !== 'none') throw new BusinessError('ไม่สามารถแก้ไขรายการอะไหล่หลังตัด/จองสต็อกแล้ว')
    if (parts) {
      const count = await tx.stockItem.count({ where: { shopId, id: { in: parts.map(p => p.stockItemId) } } })
      if (count !== parts.length) throw new BusinessError('ไม่พบรายการอะไหล่ที่เลือก')
      // Delete and re-create: parking removed rows at quantity 0 left them in
      // the table forever, and every reader then had to filter them out.
      await tx.jobPart.deleteMany({ where: { jobId: id } })
      if (parts.length > 0) {
        await tx.jobPart.createMany({ data: parts.map(part => ({ ...part, jobId: id })) })
      }
    }

    await assertAssignableUser(tx, input.assignedTo, shopId)

    const nextVehicleId = input.vehicleId !== undefined ? input.vehicleId : job.vehicleId
    const nextMemberId = input.memberId !== undefined ? input.memberId : job.memberId
    const nextStatus = input.status ?? job.status
    const nextTotal = input.totalPrice ?? Number(job.totalPrice)
    // Jobs from before the vehicle register carry no vehicle, and nothing in the
    // edit form can give them one; demanding a VIN to move such a job along its
    // lifecycle would strand it. The gate therefore holds once the job has a
    // vehicle (it must stay VIN-ready for priced states), or when the caller
    // links one now via a member, a vehicle or a VIN.
    const linksVehicle = Boolean(input.vin)
      || (input.vehicleId !== undefined && input.vehicleId !== null && input.vehicleId !== job.vehicleId)
      || (input.memberId !== undefined && input.memberId !== null && input.memberId !== job.memberId)
    const touchesLinkedVehicle = job.vehicleId !== null && (
      input.vehicleId !== undefined || input.memberId !== undefined || input.licensePlate !== undefined
      || input.status !== undefined || input.totalPrice !== undefined
    )
    const vinRelevantChange = linksVehicle || touchesLinkedVehicle
    // A vehicle resolved here is written to the job even when the caller did not
    // name one, so keep it in a local rather than mutating the caller's input.
    let linkedVehicleId: string | undefined
    // Cancelling issues nothing to the customer, so it never needs a VIN; without
    // this exemption a priced job on a placeholder vehicle could not be cancelled.
    const needsVehicle = nextStatus !== JOB_STATUS.cancelled && (PRICED_STATUSES.has(nextStatus) || nextTotal > 0)
    if (needsVehicle && vinRelevantChange) {
      const vehicle = await resolveVehicleForJob(tx, { rootShopId, memberId: nextMemberId, vehicleId: nextVehicleId, licensePlate: input.licensePlate ?? job.licensePlate, vin: input.vin ?? null, actorId: userId })
      const vehicleIdToCheck = vehicle?.id ?? nextVehicleId
      if (!vehicleIdToCheck) throw new BusinessError('กรุณาเลือกรถของลูกค้า และกรอกเลขตัวถัง (VIN) ก่อนออกใบงาน/ใบราคา')
      await assertVehicleReadyForJob(tx, rootShopId, vehicleIdToCheck)
      if (input.vehicleId === undefined && vehicle?.id && !job.vehicleId) linkedVehicleId = vehicle.id
    }

    const data = {
      ...(input.date !== undefined && { date: input.date }),
      ...(input.time !== undefined && { time: input.time }),
      ...(input.customerName !== undefined && { customerName: input.customerName }),
      ...(input.phone !== undefined && { phone: input.phone }),
      ...(input.licensePlate !== undefined && { licensePlate: input.licensePlate }),
      ...(input.odometer !== undefined && { odometer: input.odometer }),
      ...(input.symptoms !== undefined && { symptoms: input.symptoms }),
      ...(input.notes !== undefined && { notes: input.notes || null }),
      ...(input.cause !== undefined && { cause: input.cause }),
      ...(input.totalPrice !== undefined && { totalPrice: input.totalPrice }),
      ...(input.status !== undefined && { status: input.status }),
      ...(input.assignedTo !== undefined && { assignedTo: input.assignedTo || null }),
      ...(input.memberId !== undefined && { memberId: input.memberId || null }),
      ...(input.vehicleId !== undefined
        ? { vehicleId: input.vehicleId || null }
        : linkedVehicleId
          ? { vehicleId: linkedVehicleId }
          : {}),
    }
    const status = input.status ?? job.status
    let stockStatus = job.stockStatus
    const jobParts = (parts ?? job.jobParts).filter(p => p.quantity > 0)
    // Cancelling after the parts went onto the car: the shop still loses them,
    // so deduct instead of handing the reservation back.
    const consumedOnCancel = status === JOB_STATUS.cancelled && input.partsConsumed === true && jobParts.length > 0
    if ((status === JOB_STATUS.delivered || consumedOnCancel) && stockStatus === 'none' && jobParts.length) {
      await applyJobStock(tx, 'reserve', jobParts, shopId, id, userId)
      stockStatus = 'reserved'
    }
    const action = consumedOnCancel
      ? (stockStatus === 'reserved' ? 'deduct' as const : null)
      : stockActionFor(status, stockStatus)
    if (action) {
      await applyJobStock(tx, action, jobParts, shopId, id, userId, consumedOnCancel ? 'cancel' : 'job')
      Object.assign(data, { stockStatus: action === 'reserve' ? 'reserved' : action === 'deduct' ? 'deducted' : 'none' })
    }
    if (input.status !== undefined && input.status !== job.status) {
      await tx.crmActivity.create({ data: {
        rootShopId, jobId: id, memberId: job.memberId, type: 'STATUS_CHANGE', createdBy: userId,
        body: consumedOnCancel ? 'ยกเลิกใบงาน — อะไหล่ถูกใช้แล้ว หักจากคลัง' : null,
        meta: {
          kind: 'TRANSITION', from: job.status, to: input.status,
          ...(status === JOB_STATUS.cancelled && jobParts.length ? { partsConsumed: Boolean(input.partsConsumed) } : {}),
        },
      } })
    }
    if (status === JOB_STATUS.delivered) {
      await earnJobPoints(tx, { id, memberId: (input.memberId !== undefined ? input.memberId : job.memberId), totalPrice: input.totalPrice ?? Number(job.totalPrice) })
    }
    return tx.job.update({ where: { id }, data, include: {
      jobParts: { include: { stockItem: { select: { id: true, name: true, unit: true } } } },
    } })
  })
}

/**
 * Sends a delivered or cancelled job back to an open state, undoing what closing
 * it did: a delivery's stock deduction is restored and its points taken back,
 * and the target state's own stock reservation is then applied. Every revert
 * needs a reason and is written to the job's activity log.
 */
export async function revertJobStatus(
  id: string,
  input: { toStatus?: unknown; reason?: unknown },
  shopId: string, userId: string, rootShopId: string,
) {
  const reason = revertReasonOf(input.reason)
  const toStatus = typeof input.toStatus === 'string' ? input.toStatus : ''

  return runTransaction(async tx => {
    const job = await tx.job.findFirst({ where: { id, shopId }, include: { jobParts: true, transfer: true } })
    if (!job) throw new BusinessError('ไม่พบงาน', 404)
    if (!isClosedStatus(job.status)) throw new BusinessError('ย้อนได้เฉพาะใบงานที่ส่งมอบหรือยกเลิกแล้ว', 422)
    const reopened = await reopenJob(tx, job, toStatus, reason, { shopId, userId, rootShopId })
    return tx.job.update({ where: { id }, data: reopened, include: jobInclude })
  })
}
