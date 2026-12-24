import { Prisma } from '@prisma/client'
import { nextJobNumber } from './job-number'
import { BusinessError, runTransaction } from '@/features/shared/transactions'
import { applyJobStock, validateParts } from '@/features/stock/job-stock.service'
import { earnJobPoints } from '@/features/members/points.service'
import { canTransition, isJobStatus, JOB_STATUS, stockActionFor } from './job-status'
import { assertVehicleReadyForJob, upsertVehicleForMember } from '@/features/crm/customer.service'
import { normalizePhone, normalizePlate } from '@/lib/normalize'

type JobFields = {
  date?: string; time?: string; customerName?: string; phone?: string; licensePlate?: string; vin?: string | null
  odometer?: number; symptoms?: string[]; notes?: string | null; cause?: string
  totalPrice?: number; status?: string; assignedTo?: string | null; memberId?: string | null; vehicleId?: string | null; parts?: unknown
}

function validateFields(input: JobFields) {
  if (input.status !== undefined && !isJobStatus(input.status)) throw new BusinessError('สถานะงานไม่ถูกต้อง')
  if (input.totalPrice !== undefined && (!Number.isFinite(input.totalPrice) || input.totalPrice < 0 ||
    new Prisma.Decimal(input.totalPrice).decimalPlaces() > 2 || input.totalPrice > 999999999999.99)) {
    throw new BusinessError('ราคารวมไม่ถูกต้อง (ทศนิยมไม่เกิน 2 ตำแหน่ง)')
  }
  if (input.odometer !== undefined && (!Number.isSafeInteger(input.odometer) || input.odometer < 0)) throw new BusinessError('เลขไมล์ไม่ถูกต้อง')
}

const PRICED_STATUSES = new Set<string>([JOB_STATUS.approved, JOB_STATUS.inProgress, JOB_STATUS.completed, JOB_STATUS.delivered])

async function resolveVehicleForJob(tx: any, input: { rootShopId: string; memberId?: string | null; vehicleId?: string | null; licensePlate?: string; vin?: string | null; actorId: string }) {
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
    const items = await tx.stockItem.findMany({ where: { shopId, id: { in: parts.map(p => p.stockItemId) } }, select: { id: true } })
    if (items.length !== parts.length) throw new BusinessError('ไม่พบรายการอะไหล่ที่เลือก')

    const resolvedVehicle = await resolveVehicleForJob(tx, { rootShopId, memberId: fields.memberId ?? null, vehicleId: fields.vehicleId ?? null, licensePlate: fields.licensePlate, vin: fields.vin ?? null, actorId: userId })
    if (PRICED_STATUSES.has(fields.status!) || (fields.totalPrice ?? 0) > 0) {
      if (!resolvedVehicle) throw new BusinessError('กรุณาเลือกรถของลูกค้า และกรอกเลขตัวถัง (VIN) ก่อนออกใบงาน/ใบราคา')
      await assertVehicleReadyForJob(tx, rootShopId, resolvedVehicle.id)
    }

    const jobNo = await nextJobNumber(tx, fields.date!)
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

export function updateJob(id: string, input: JobFields, shopId: string, userId: string, rootShopId?: string) {
  validateFields(input)
  const parts = input.parts === undefined ? null : validateParts(input.parts)
  return runTransaction(async tx => {
    const job = await tx.job.findFirst({
      where: { id, OR: [{ shopId }, { transfer: { toShopId: shopId, status: 'ACCEPTED' } }] },
      include: { jobParts: true, transfer: true },
    })
    if (!job) throw new BusinessError('ไม่พบงาน', 404)
    if (job.shopId === shopId && job.transfer?.status === 'ACCEPTED') throw new BusinessError('งานถูกโอนไปแล้ว ไม่สามารถแก้ไขได้', 422)
    if (job.status === JOB_STATUS.delivered || job.status === JOB_STATUS.cancelled) throw new BusinessError('ไม่สามารถแก้ไขงานที่ปิดแล้ว')
    if (input.status && (!canTransition(job.status, input.status) || (input.status === JOB_STATUS.transferred && job.status !== JOB_STATUS.transferred))) {
      throw new BusinessError('เปลี่ยนสถานะงานไม่ถูกต้อง')
    }
    if (parts && job.stockStatus !== 'none') throw new BusinessError('ไม่สามารถแก้ไขรายการอะไหล่หลังตัด/จองสต็อกแล้ว')
    if (parts) {
      const count = await tx.stockItem.count({ where: { shopId, id: { in: parts.map(p => p.stockItemId) } } })
      if (count !== parts.length) throw new BusinessError('ไม่พบรายการอะไหล่ที่เลือก')
      await tx.jobPart.updateMany({ where: { jobId: id }, data: { quantity: 0 } })
      for (const part of parts) {
        await tx.jobPart.upsert({
          where: { jobId_stockItemId: { jobId: id, stockItemId: part.stockItemId } },
          create: { ...part, jobId: id },
          update: { quantity: part.quantity },
        })
      }
    }

    const effectiveRootShopId = rootShopId ?? (job as any).shopId
    const nextVehicleId = input.vehicleId !== undefined ? input.vehicleId : job.vehicleId
    const nextMemberId = input.memberId !== undefined ? input.memberId : job.memberId
    const nextStatus = input.status ?? job.status
    const nextTotal = input.totalPrice ?? Number(job.totalPrice)
    const vinRelevantChange = input.vin !== undefined || input.vehicleId !== undefined || input.licensePlate !== undefined || input.memberId !== undefined || input.status !== undefined || input.totalPrice !== undefined
    if ((PRICED_STATUSES.has(nextStatus) || nextTotal > 0) && vinRelevantChange) {
      const vehicle = await resolveVehicleForJob(tx, { rootShopId: effectiveRootShopId, memberId: nextMemberId, vehicleId: nextVehicleId, licensePlate: input.licensePlate ?? job.licensePlate, vin: input.vin ?? null, actorId: userId })
      const vehicleIdToCheck = vehicle?.id ?? nextVehicleId
      if (!vehicleIdToCheck) throw new BusinessError('กรุณาเลือกรถของลูกค้า และกรอกเลขตัวถัง (VIN) ก่อนออกใบงาน/ใบราคา')
      await assertVehicleReadyForJob(tx, effectiveRootShopId, vehicleIdToCheck)
      if (input.vehicleId === undefined && vehicle?.id && !job.vehicleId) (input as any).vehicleId = vehicle.id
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
      ...(input.vehicleId !== undefined && { vehicleId: input.vehicleId || null }),
    }
    const status = input.status ?? job.status
    let stockStatus = job.stockStatus
    const jobParts = (parts ?? job.jobParts).filter(p => p.quantity > 0)
    if (status === JOB_STATUS.delivered && stockStatus === 'none' && jobParts.length) {
      await applyJobStock(tx, 'reserve', jobParts, shopId, id, userId)
      stockStatus = 'reserved'
    }
    const action = stockActionFor(status, stockStatus)
    if (action) {
      await applyJobStock(tx, action, jobParts, shopId, id, userId)
      Object.assign(data, { stockStatus: action === 'reserve' ? 'reserved' : action === 'deduct' ? 'deducted' : 'none' })
    }
    if (status === JOB_STATUS.delivered) {
      await earnJobPoints(tx, { id, memberId: (input.memberId !== undefined ? input.memberId : job.memberId), totalPrice: input.totalPrice ?? Number(job.totalPrice) })
    }
    return tx.job.update({ where: { id }, data, include: {
      jobParts: { include: { stockItem: { select: { id: true, name: true, unit: true } } } },
    } })
  })
}


