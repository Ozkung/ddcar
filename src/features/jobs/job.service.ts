import { Prisma } from '@prisma/client'
import { nextJobNumber } from './job-number'
import { BusinessError, runTransaction, type Transaction } from '@/features/shared/transactions'
import { applyJobStock, reconcileJobStock, validateParts, type Part } from '@/features/stock/job-stock.service'
import { syncJobPoints } from '@/features/members/points.service'
import { canSetStatus, isJobStatus, JOB_STATUS, stockStateFor, type JobStockStatus } from './job-status'
import { upsertVehicleForMember } from '@/features/crm/customer.service'
import { normalizePhone, normalizePlate } from '@/lib/normalize'

type JobFields = {
  date?: string; time?: string; customerName?: string; phone?: string; licensePlate?: string; vin?: string | null
  odometer?: number; symptoms?: string[]; notes?: string | null; cause?: string
  totalPrice?: number; status?: string; assignedTo?: string | null; memberId?: string | null; vehicleId?: string | null; parts?: unknown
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
}

const jobInclude = { jobParts: { include: { stockItem: { select: { id: true, name: true, unit: true } } } } } as const

/** A job may only be handed to an active user of the shop that owns it. */
async function assertAssignableUser(tx: Transaction, assignedTo: string | null | undefined, shopId: string) {
  if (!assignedTo) return
  const user = await tx.user.findFirst({
    where: { id: assignedTo, shopId, isActive: true },
    select: { id: true },
  })
  if (!user) throw new BusinessError('ไม่พบช่างที่เลือกในร้านนี้')
}

async function assertMember(tx: Transaction, memberId: string | null | undefined, rootShopId: string) {
  if (!memberId) return null
  const member = await tx.member.findFirst({ where: { id: memberId, rootShopId, isActive: true, deletedAt: null } })
  if (!member) throw new BusinessError('ไม่พบสมาชิกที่เลือก')
  return member
}

/**
 * Finds the vehicle a job is about, when there is enough to go on: the one the
 * caller named, else the one already registered under the plate, else a new
 * one under the member. Never a requirement: a job with no vehicle in the
 * register is still a job. The receipt and the CRM simply show less.
 */
async function linkVehicleForJob(tx: Transaction, input: { rootShopId: string; memberId?: string | null; vehicleId?: string | null; licensePlate?: string; vin?: string | null; actorId: string }) {
  if (input.vehicleId) {
    const vehicle = await tx.vehicle.findFirst({ where: { id: input.vehicleId, rootShopId: input.rootShopId, deletedAt: null } })
    if (!vehicle) throw new BusinessError('ไม่พบรถที่เลือก', 404)
    return vehicle
  }
  const plateNorm = normalizePlate(input.licensePlate)
  if (!plateNorm) return null
  const found = await tx.vehicle.findFirst({ where: { rootShopId: input.rootShopId, plateNorm, deletedAt: null } })
  if (found) return found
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
    const member = await assertMember(tx, fields.memberId, rootShopId)
    await assertAssignableUser(tx, fields.assignedTo, shopId)
    const items = await tx.stockItem.findMany({ where: { shopId, id: { in: parts.map(p => p.stockItemId) } }, select: { id: true } })
    if (items.length !== parts.length) throw new BusinessError('ไม่พบรายการอะไหล่ที่เลือก')

    const vehicle = await linkVehicleForJob(tx, { rootShopId, memberId: fields.memberId ?? null, vehicleId: fields.vehicleId ?? null, licensePlate: fields.licensePlate, vin: fields.vin ?? null, actorId: userId })

    const jobNo = await nextJobNumber(tx, shopId, fields.date!)
    const stockStatus = stockStateFor(fields.status!)
    const job = await tx.job.create({ data: {
      jobNo, shopId, createdBy: userId, date: fields.date!, time: fields.time!,
      customerName: member?.name || fields.customerName || '', phone: member?.phone || normalizePhone(fields.phone) || fields.phone || '', licensePlate: vehicle?.plateRaw || fields.licensePlate || '',
      odometer: fields.odometer!, symptoms: Array.isArray(fields.symptoms) ? fields.symptoms : [],
      notes: fields.notes || null, cause: fields.cause!, totalPrice: fields.totalPrice!, status: fields.status!,
      assignedTo: fields.assignedTo || null, memberId: fields.memberId || null, vehicleId: vehicle?.id ?? fields.vehicleId ?? null,
      stockStatus,
      jobParts: { create: parts },
    } })
    if (stockStatus === 'reserved') await applyJobStock(tx, 'reserve', parts, shopId, job.id, userId)
    return { id: job.id, jobNo: job.jobNo }
  })
}

/**
 * One rule: whoever may edit a job may change anything on it, in any status,
 * and set any status (except "ถ่ายงานออก", which only a transfer sets). The
 * service derives the consequences instead of asking the user about them:
 * stock is moved from what the old status held to what the new one holds
 * (forwards or backwards, with the old part list handed back if the list
 * changed), the member's points are brought to what a delivered job at this
 * price earns or to zero, and every status or price change is written to the
 * job's history. The only refusals left are physical ones: parts the shop
 * does not have, points the member has already spent.
 */
export function updateJob(id: string, input: JobFields, shopId: string, userId: string, rootShopId: string) {
  validateFields(input)
  const parts = input.parts === undefined ? null : validateParts(input.parts)
  return runTransaction(async tx => {
    const job = await tx.job.findFirst({
      where: { id, OR: [{ shopId }, { transfer: { toShopId: shopId, status: 'ACCEPTED' } }] },
      include: { jobParts: true, transfer: true },
    })
    if (!job) throw new BusinessError('ไม่พบงาน', 404)
    if (job.shopId === shopId && job.transfer?.status === 'ACCEPTED') throw new BusinessError('งานถูกโอนไปแล้ว ไม่สามารถแก้ไขได้', 422)
    if (input.status !== undefined && !canSetStatus(job.status, input.status)) {
      throw new BusinessError('สถานะ "ถ่ายงานออก" ตั้งได้จากการโอนงานเท่านั้น', 422)
    }
    if (parts) {
      const count = await tx.stockItem.count({ where: { shopId, id: { in: parts.map(p => p.stockItemId) } } })
      if (count !== parts.length) throw new BusinessError('ไม่พบรายการอะไหล่ที่เลือก')
    }
    await assertAssignableUser(tx, input.assignedTo, shopId)
    await assertMember(tx, input.memberId, rootShopId)

    const nextStatus = input.status ?? job.status
    const nextTotal = input.totalPrice ?? Number(job.totalPrice)
    const nextMemberId = input.memberId !== undefined ? input.memberId : job.memberId
    const nextVehicleId = input.vehicleId !== undefined ? input.vehicleId : job.vehicleId

    // Link a vehicle when the edit gives us something new to link by.
    let linkedVehicleId: string | undefined
    const identityTouched = input.vehicleId !== undefined || input.memberId !== undefined || input.licensePlate !== undefined || Boolean(input.vin)
    if (identityTouched) {
      const vehicle = await linkVehicleForJob(tx, { rootShopId, memberId: nextMemberId, vehicleId: nextVehicleId, licensePlate: input.licensePlate ?? job.licensePlate, vin: input.vin ?? null, actorId: userId })
      if (vehicle && vehicle.id !== job.vehicleId) linkedVehicleId = vehicle.id
    }

    // Stock: from what the job held to what it holds now.
    const currentParts: Part[] = job.jobParts.filter(p => p.quantity > 0).map(p => ({ stockItemId: p.stockItemId, quantity: p.quantity }))
    const nextParts = parts ?? currentParts
    const stockStatus = await reconcileJobStock(tx, {
      jobId: id, shopId, userId,
      from: { stockStatus: job.stockStatus as JobStockStatus, parts: currentParts },
      to: { stockStatus: stockStateFor(nextStatus), parts: nextParts },
    })
    if (parts) {
      // Delete and re-create: parking removed rows at quantity 0 left them in
      // the table forever, and every reader then had to filter them out.
      await tx.jobPart.deleteMany({ where: { jobId: id } })
      if (parts.length > 0) await tx.jobPart.createMany({ data: parts.map(part => ({ ...part, jobId: id })) })
    }

    // Points: the previous member gives the job's points back if the job moved
    // to someone else; the current member holds what the status and price earn.
    const statusChanged = input.status !== undefined && input.status !== job.status
    const priceChanged = input.totalPrice !== undefined && input.totalPrice !== Number(job.totalPrice)
    const note = statusChanged
      ? `เปลี่ยนสถานะใบงาน ${job.status} → ${nextStatus}`
      : priceChanged
        ? `แก้ราคาใบงาน ${Number(job.totalPrice)} → ${nextTotal}`
        : 'ปรับตามการแก้ไขใบงาน'
    if (job.memberId && nextMemberId !== job.memberId) {
      await syncJobPoints(tx, { jobId: id, memberId: job.memberId, delivered: false, totalPrice: nextTotal, userId, note: 'เปลี่ยนสมาชิกของใบงาน' })
    }
    if (nextMemberId) {
      await syncJobPoints(tx, { jobId: id, memberId: nextMemberId, delivered: nextStatus === JOB_STATUS.delivered, totalPrice: nextTotal, userId, note })
    }

    if (statusChanged) {
      await tx.crmActivity.create({ data: {
        rootShopId, jobId: id, memberId: nextMemberId, type: 'STATUS_CHANGE', createdBy: userId,
        meta: { kind: 'TRANSITION', from: job.status, to: nextStatus },
      } })
    }
    if (priceChanged) {
      await tx.crmActivity.create({ data: {
        rootShopId, jobId: id, memberId: nextMemberId, type: 'STATUS_CHANGE', createdBy: userId,
        meta: { kind: 'PRICE_CHANGE', fromPrice: Number(job.totalPrice), toPrice: nextTotal },
      } })
    }

    return tx.job.update({
      where: { id },
      data: {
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
        stockStatus,
      },
      include: jobInclude,
    })
  })
}
