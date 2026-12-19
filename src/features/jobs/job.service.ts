import { Prisma } from '@prisma/client'
import { nextJobNumber } from './job-number'
import { BusinessError, runTransaction } from '@/features/shared/transactions'
import { applyJobStock, validateParts } from '@/features/stock/job-stock.service'
import { earnJobPoints } from '@/features/members/points.service'
import { canTransition, isJobStatus, JOB_STATUS, stockActionFor } from './job-status'

type JobFields = {
  date?: string; time?: string; customerName?: string; phone?: string; licensePlate?: string
  odometer?: number; symptoms?: string[]; notes?: string | null; cause?: string
  totalPrice?: number; status?: string; assignedTo?: string | null; memberId?: string | null; parts?: unknown
}

function validateFields(input: JobFields) {
  if (input.status !== undefined && !isJobStatus(input.status)) throw new BusinessError('สถานะงานไม่ถูกต้อง')
  if (input.totalPrice !== undefined && (!Number.isFinite(input.totalPrice) || input.totalPrice < 0 ||
    new Prisma.Decimal(input.totalPrice).decimalPlaces() > 2 || input.totalPrice > 999999999999.99)) {
    throw new BusinessError('ราคาต้องไม่ติดลบและมีทศนิยมไม่เกิน 2 ตำแหน่ง')
  }
  if (input.odometer !== undefined && (!Number.isSafeInteger(input.odometer) || input.odometer < 0)) throw new BusinessError('เลขไมล์ไม่ถูกต้อง')
}

export function createJob(input: JobFields, shopId: string, userId: string, rootShopId: string) {
  validateFields(input)
  if (!input.date || !input.time || !input.customerName || !input.phone || !input.licensePlate ||
    input.odometer === undefined || !input.cause || input.totalPrice === undefined ||
    !input.status || ![JOB_STATUS.approved, JOB_STATUS.inProgress, JOB_STATUS.completed].includes(input.status as typeof JOB_STATUS.approved)) {
    throw new BusinessError('กรุณากรอกข้อมูลใบงานให้ครบ')
  }
  const fields = { ...input }
  const parts = validateParts(input.parts ?? [])
  return runTransaction(async tx => {
    if (fields.memberId && !await tx.member.findFirst({ where: { id: fields.memberId, rootShopId, isActive: true } })) {
      throw new BusinessError('ไม่พบสมาชิกนี้ในร้าน')
    }
    const items = await tx.stockItem.findMany({ where: { shopId, id: { in: parts.map(p => p.stockItemId) } }, select: { id: true } })
    if (items.length !== parts.length) throw new BusinessError('ไม่พบอะไหล่บางรายการในร้าน')
    const jobNo = await nextJobNumber(tx, fields.date!)
    const reserve = stockActionFor(fields.status!, 'none') === 'reserve'
    const job = await tx.job.create({ data: {
      jobNo, shopId, createdBy: userId, date: fields.date!, time: fields.time!,
      customerName: fields.customerName!, phone: fields.phone!, licensePlate: fields.licensePlate!,
      odometer: fields.odometer!, symptoms: Array.isArray(fields.symptoms) ? fields.symptoms : [],
      notes: fields.notes || null, cause: fields.cause!, totalPrice: fields.totalPrice!, status: fields.status!,
      assignedTo: fields.assignedTo || null, memberId: fields.memberId || null,
      stockStatus: reserve ? 'reserved' : 'none',
      jobParts: { create: parts },
    } })
    if (reserve) await applyJobStock(tx, 'reserve', parts, shopId, job.id, userId)
    return { id: job.id, jobNo: job.jobNo }
  })
}

export function updateJob(id: string, input: JobFields, shopId: string, userId: string) {
  validateFields(input)
  const parts = input.parts === undefined ? null : validateParts(input.parts)
  return runTransaction(async tx => {
    const job = await tx.job.findFirst({
      where: { id, OR: [{ shopId }, { transfer: { toShopId: shopId, status: 'ACCEPTED' } }] },
      include: { jobParts: true, transfer: true },
    })
    if (!job) throw new BusinessError('ไม่พบใบงาน', 404)
    if (job.shopId === shopId && job.transfer?.status === 'ACCEPTED') throw new BusinessError('งานถูกโอนออกแล้ว', 422)
    if (job.status === JOB_STATUS.delivered || job.status === JOB_STATUS.cancelled) throw new BusinessError('ใบงานสิ้นสุดแล้ว')
    if (input.status && (!canTransition(job.status, input.status) || (input.status === JOB_STATUS.transferred && job.status !== JOB_STATUS.transferred))) {
      throw new BusinessError('ไม่สามารถเปลี่ยนสถานะงานนี้ได้')
    }
    if (parts && job.stockStatus !== 'none') throw new BusinessError('ไม่สามารถแก้ไขอะไหล่หลังจองหรือตัดสต็อก')
    if (parts) {
      const count = await tx.stockItem.count({ where: { shopId, id: { in: parts.map(p => p.stockItemId) } } })
      if (count !== parts.length) throw new BusinessError('ไม่พบอะไหล่บางรายการในร้าน')
      await tx.jobPart.deleteMany({ where: { jobId: id } })
      if (parts.length) await tx.jobPart.createMany({ data: parts.map(p => ({ ...p, jobId: id })) })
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
    }
    const status = input.status ?? job.status
    let stockStatus = job.stockStatus
    const jobParts = parts ?? job.jobParts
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
      await earnJobPoints(tx, { id, memberId: job.memberId, totalPrice: input.totalPrice ?? Number(job.totalPrice) })
    }
    return tx.job.update({ where: { id }, data, include: {
      jobParts: { include: { stockItem: { select: { id: true, name: true, unit: true } } } },
    } })
  })
}
