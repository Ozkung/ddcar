import { randomUUID } from 'node:crypto'
import { CrmActivityType, DealStage, LeadStatus, MemberSource, QuotationStatus, type Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { BusinessError, runTransaction, type Transaction } from '@/features/shared/transactions'
import { assertVehicleReadyForJob } from './customer.service'
import { softDeleteById } from './soft-delete'

type CrmDb = Transaction | typeof prisma
type SoftDeleteModel = Parameters<typeof softDeleteById>[1]

const LEAD_STATUSES: string[] = Object.values(LeadStatus)
const DEAL_STAGES: string[] = Object.values(DealStage)
const QUOTATION_STATUSES: string[] = Object.values(QuotationStatus)
const ACTIVITY_TYPES: string[] = Object.values(CrmActivityType)
const MEMBER_SOURCES: string[] = Object.values(MemberSource)

function clean(value: unknown): string | null {
  if (value == null) return null
  const text = String(value).trim()
  return text || null
}

function numberValue(value: unknown, label: string): number {
  const num = Number(value)
  if (!Number.isFinite(num) || num < 0) throw new BusinessError(`${label}ไม่ถูกต้อง`)
  return Math.round(num * 100) / 100
}

async function ensureMember(db: CrmDb, rootShopId: string, memberId: string | null) {
  if (!memberId) return null
  const member = await db.member.findFirst({ where: { id: memberId, rootShopId, deletedAt: null }, select: { id: true } })
  if (!member) throw new BusinessError('ไม่พบลูกค้า', 404)
  return member
}

async function ensureVehicle(db: CrmDb, rootShopId: string, vehicleId: string | null) {
  if (!vehicleId) return null
  const vehicle = await db.vehicle.findFirst({ where: { id: vehicleId, rootShopId, deletedAt: null }, select: { id: true } })
  if (!vehicle) throw new BusinessError('ไม่พบรถ', 404)
  return vehicle
}

async function ensureLead(db: CrmDb, rootShopId: string, leadId: string | null) {
  if (!leadId) return null
  const lead = await db.lead.findFirst({ where: { id: leadId, rootShopId, deletedAt: null }, select: { id: true } })
  if (!lead) throw new BusinessError('ไม่พบ Lead', 404)
  return lead
}

async function ensureDeal(db: CrmDb, rootShopId: string, dealId: string | null) {
  if (!dealId) return null
  const deal = await db.deal.findFirst({ where: { id: dealId, rootShopId, deletedAt: null }, select: { id: true } })
  if (!deal) throw new BusinessError('ไม่พบ Deal', 404)
  return deal
}

function validateEnum(value: unknown, allowed: string[], label: string) {
  if (value == null || value === '') return null
  const text = String(value)
  if (!allowed.includes(text)) throw new BusinessError(`${label}ไม่ถูกต้อง`)
  return text
}

export function nextQuoteNumber() {
  const now = new Date()
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
  return `QT-${ymd}-${randomUUID().slice(0, 8).toUpperCase()}`
}

export function calculateQuoteTotals(items: { qty: number; unitPrice: number }[], discount: number) {
  const subtotal = Math.round(items.reduce((sum, item) => sum + item.qty * item.unitPrice, 0) * 100) / 100
  const total = Math.max(0, Math.round((subtotal - discount) * 100) / 100)
  return { subtotal, total }
}

export async function listLeads(rootShopId: string, memberId?: string | null, status?: string | null) {
  return prisma.lead.findMany({
    where: { rootShopId, deletedAt: null, ...(memberId ? { memberId } : {}), ...(status ? { status: status as LeadStatus } : {}) },
    include: { member: { select: { id: true, name: true, phone: true } }, vehicle: { select: { id: true, plateRaw: true, vin: true, vehicleKey: true } } },
    orderBy: { createdAt: 'desc' }, take: 100,
  })
}

export async function createLead(input: any, rootShopId: string, actorId: string) {
  const title = clean(input.title)
  if (!title) throw new BusinessError('กรุณากรอกชื่อ Lead')
  const memberId = clean(input.memberId)
  const vehicleId = clean(input.vehicleId)
  const source = validateEnum(input.source, MEMBER_SOURCES, 'แหล่งที่มา') ?? MemberSource.OTHER
  const status = validateEnum(input.status, LEAD_STATUSES, 'สถานะ Lead') ?? LeadStatus.NEW
  await ensureMember(prisma, rootShopId, memberId)
  if (vehicleId) await ensureVehicle(prisma, rootShopId, vehicleId)
  return runTransaction(async tx => {
    const lead = await tx.lead.create({ data: { rootShopId, title, source: source as MemberSource, status: status as LeadStatus, note: clean(input.note), memberId, vehicleId, assignedToUserId: clean(input.assignedToUserId) } })
    await tx.crmActivity.create({ data: { rootShopId, leadId: lead.id, memberId, vehicleId, type: CrmActivityType.STATUS_CHANGE, body: `สร้าง Lead: ${title}`, createdBy: actorId } })
    return lead
  })
}

export async function updateLead(id: string, input: any, rootShopId: string, actorId: string) {
  const existing = await prisma.lead.findFirst({ where: { id, rootShopId, deletedAt: null }, select: { id: true } })
  if (!existing) throw new BusinessError('ไม่พบ Lead', 404)
  const memberId = input.memberId === undefined ? undefined : clean(input.memberId)
  const vehicleId = input.vehicleId === undefined ? undefined : clean(input.vehicleId)
  const status = validateEnum(input.status, LEAD_STATUSES, 'สถานะ Lead')
  if (memberId !== undefined) await ensureMember(prisma, rootShopId, memberId)
  if (vehicleId !== undefined && vehicleId) await ensureVehicle(prisma, rootShopId, vehicleId)
  if (input.title !== undefined && !clean(input.title)) throw new BusinessError('กรุณากรอกชื่อ Lead')
  return runTransaction(async tx => {
    const data: Prisma.LeadUncheckedUpdateInput = {
      ...(input.title !== undefined && { title: String(input.title).trim() }),
      ...(input.note !== undefined && { note: clean(input.note) }),
      ...(input.assignedToUserId !== undefined && { assignedToUserId: clean(input.assignedToUserId) }),
      ...(memberId !== undefined && { memberId }),
      ...(vehicleId !== undefined && { vehicleId }),
      ...(status !== null && { status: status as LeadStatus }),
      ...(input.source !== undefined && { source: (validateEnum(input.source, MEMBER_SOURCES, 'แหล่งที่มา') ?? MemberSource.OTHER) as MemberSource }),
    }
    const lead = await tx.lead.update({ where: { id }, data })
    if (status !== null) await tx.crmActivity.create({ data: { rootShopId, leadId: id, memberId: lead.memberId, type: CrmActivityType.STATUS_CHANGE, body: `เปลี่ยนสถานะ Lead เป็น ${status}`, createdBy: actorId } })
    return lead
  })
}

export async function listDeals(rootShopId: string, memberId?: string | null, stage?: string | null) {
  return prisma.deal.findMany({
    where: { rootShopId, deletedAt: null, ...(memberId ? { memberId } : {}), ...(stage ? { stage: stage as DealStage } : {}) },
    include: { member: { select: { id: true, name: true, phone: true } }, vehicle: { select: { id: true, plateRaw: true, vin: true, vehicleKey: true } }, lead: { select: { id: true, title: true } } },
    orderBy: { createdAt: 'desc' }, take: 100,
  })
}

export async function createDeal(input: any, rootShopId: string, actorId: string) {
  const title = clean(input.title)
  const memberId = clean(input.memberId)
  if (!title) throw new BusinessError('กรุณากรอกชื่อ Deal')
  if (!memberId) throw new BusinessError('กรุณาเลือกลูกค้า')
  await ensureMember(prisma, rootShopId, memberId)
  const leadId = clean(input.leadId)
  const vehicleId = clean(input.vehicleId)
  await ensureLead(prisma, rootShopId, leadId)
  if (vehicleId) await ensureVehicle(prisma, rootShopId, vehicleId)
  const stage = validateEnum(input.stage, DEAL_STAGES, 'ขั้นตอน Deal') ?? DealStage.OPEN
  const expectedAmount = input.expectedAmount == null || input.expectedAmount === '' ? null : numberValue(input.expectedAmount, 'มูลค่าที่คาดหวัง')
  return runTransaction(async tx => {
    const deal = await tx.deal.create({ data: { rootShopId, memberId, title, stage: stage as DealStage, expectedAmount, note: clean(input.note), leadId, vehicleId, assignedToUserId: clean(input.assignedToUserId), closedAt: stage === DealStage.WON || stage === DealStage.LOST ? new Date() : null } })
    await tx.crmActivity.create({ data: { rootShopId, dealId: deal.id, memberId, leadId, vehicleId, type: CrmActivityType.STATUS_CHANGE, body: `สร้าง Deal: ${title}`, createdBy: actorId } })
    return deal
  })
}

export async function updateDeal(id: string, input: any, rootShopId: string, actorId: string) {
  const existing = await prisma.deal.findFirst({ where: { id, rootShopId, deletedAt: null }, select: { id: true, memberId: true, stage: true, closedAt: true } })
  if (!existing) throw new BusinessError('ไม่พบ Deal', 404)
  const memberId = input.memberId === undefined ? undefined : (clean(input.memberId) ?? '')
  if (memberId !== undefined && !memberId) throw new BusinessError('กรุณาเลือกลูกค้า')
  const vehicleId = input.vehicleId === undefined ? undefined : clean(input.vehicleId)
  const leadId = input.leadId === undefined ? undefined : clean(input.leadId)
  const stage = validateEnum(input.stage, DEAL_STAGES, 'ขั้นตอน Deal')
  if (memberId !== undefined) await ensureMember(prisma, rootShopId, memberId)
  if (vehicleId !== undefined && vehicleId) await ensureVehicle(prisma, rootShopId, vehicleId)
  if (leadId !== undefined) await ensureLead(prisma, rootShopId, leadId)
  if (input.title !== undefined && !clean(input.title)) throw new BusinessError('กรุณากรอกชื่อ Deal')
  return runTransaction(async tx => {
    const nextStage = stage ?? existing.stage
    const data: Prisma.DealUncheckedUpdateInput = {
      ...(input.title !== undefined && { title: String(input.title).trim() }),
      ...(input.note !== undefined && { note: clean(input.note) }),
      ...(input.assignedToUserId !== undefined && { assignedToUserId: clean(input.assignedToUserId) }),
      ...(input.expectedAmount !== undefined && { expectedAmount: input.expectedAmount == null || input.expectedAmount === '' ? null : numberValue(input.expectedAmount, 'มูลค่าที่คาดหวัง') }),
      ...(memberId !== undefined && { memberId }),
      ...(vehicleId !== undefined && { vehicleId }),
      ...(leadId !== undefined && { leadId }),
      ...(stage !== null && { stage: stage as DealStage }),
      ...((nextStage === DealStage.WON || nextStage === DealStage.LOST) && !existing.closedAt ? { closedAt: new Date() } : {}),
      ...((nextStage === DealStage.OPEN || nextStage === DealStage.QUOTED || nextStage === DealStage.NEGOTIATING) ? { closedAt: null } : {}),
    }
    const deal = await tx.deal.update({ where: { id }, data })
    if (stage !== null) await tx.crmActivity.create({ data: { rootShopId, dealId: id, memberId: deal.memberId, leadId: deal.leadId, vehicleId: deal.vehicleId, type: CrmActivityType.STATUS_CHANGE, body: `เปลี่ยนขั้นตอน Deal เป็น ${stage}`, createdBy: actorId } })
    return deal
  })
}

export async function listQuotations(rootShopId: string, memberId?: string | null, status?: string | null) {
  return prisma.quotation.findMany({
    where: { rootShopId, deletedAt: null, ...(memberId ? { memberId } : {}), ...(status ? { status: status as QuotationStatus } : {}) },
    include: { member: { select: { id: true, name: true, phone: true } }, vehicle: { select: { id: true, plateRaw: true, vin: true, vehicleKey: true } }, deal: { select: { id: true, title: true } }, items: { where: { deletedAt: null }, orderBy: { id: 'asc' } } },
    orderBy: { createdAt: 'desc' }, take: 100,
  })
}

function normalizeQuoteItems(inputItems: unknown) {
  if (!Array.isArray(inputItems) || inputItems.length === 0) throw new BusinessError('กรุณาเพิ่มรายการในใบเสนอราคา')
  return inputItems.map(item => {
    const description = clean((item as any)?.description)
    if (!description) throw new BusinessError('กรุณากรอกรายละเอียดรายการ')
    const qty = numberValue((item as any)?.qty, 'จำนวน')
    const unitPrice = numberValue((item as any)?.unitPrice, 'ราคาต่อหน่วย')
    if (qty <= 0) throw new BusinessError('จำนวนต้องมากกว่า 0')
    return { stockItemId: clean((item as any)?.stockItemId), description, qty, unitPrice, lineTotal: Math.round(qty * unitPrice * 100) / 100 }
  })
}

export async function createQuotation(input: any, rootShopId: string, actorId: string) {
  const memberId = clean(input.memberId)
  const vehicleId = clean(input.vehicleId)
  if (!memberId) throw new BusinessError('กรุณาเลือกลูกค้า')
  if (!vehicleId) throw new BusinessError('กรุณาเลือกรถที่มีเลขตัวถัง (VIN) ก่อนออกใบเสนอราคา')
  await ensureMember(prisma, rootShopId, memberId)
  await assertVehicleReadyForJob(prisma, rootShopId, vehicleId)
  const dealId = clean(input.dealId)
  await ensureDeal(prisma, rootShopId, dealId)
  const items = normalizeQuoteItems(input.items)
  const discount = input.discount == null || input.discount === '' ? 0 : numberValue(input.discount, 'ส่วนลด')
  const totals = calculateQuoteTotals(items, discount)
  return runTransaction(async tx => {
    await assertVehicleReadyForJob(tx, rootShopId, vehicleId)
    const quotation = await tx.quotation.create({
      data: { rootShopId, quoteNo: nextQuoteNumber(), memberId, vehicleId, dealId, status: QuotationStatus.DRAFT, validUntil: input.validUntil ? new Date(input.validUntil) : null, subtotal: totals.subtotal, discount, total: totals.total, note: clean(input.note), createdBy: actorId, items: { create: items } },
      include: { items: true },
    })
    await tx.crmActivity.create({ data: { rootShopId, dealId, memberId, vehicleId, type: CrmActivityType.SYSTEM, body: `สร้างใบเสนอราคา ${quotation.quoteNo}`, createdBy: actorId } })
    return quotation
  })
}

export async function updateQuotation(id: string, input: any, rootShopId: string, actorId: string) {
  const existing = await prisma.quotation.findFirst({ where: { id, rootShopId, deletedAt: null }, select: { id: true, dealId: true, memberId: true, vehicleId: true, status: true } })
  if (!existing) throw new BusinessError('ไม่พบใบเสนอราคา', 404)
  const status = validateEnum(input.status, QUOTATION_STATUSES, 'สถานะใบเสนอราคา')
  return runTransaction(async tx => {
    const quotation = await tx.quotation.update({
      where: { id },
      data: { ...(input.note !== undefined && { note: clean(input.note) }), ...(input.validUntil !== undefined && { validUntil: input.validUntil ? new Date(input.validUntil) : null }), ...(status !== null && { status: status as QuotationStatus }) },
    })
    if (status !== null) await tx.crmActivity.create({ data: { rootShopId, dealId: existing.dealId, memberId: existing.memberId, vehicleId: existing.vehicleId, type: CrmActivityType.STATUS_CHANGE, body: `เปลี่ยนสถานะใบเสนอราคาเป็น ${status}`, createdBy: actorId } })
    return quotation
  })
}

export async function listActivities(rootShopId: string, filters: { memberId?: string | null; vehicleId?: string | null; leadId?: string | null; dealId?: string | null }) {
  return prisma.crmActivity.findMany({ where: { rootShopId, deletedAt: null, ...(filters.memberId ? { memberId: filters.memberId } : {}), ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}), ...(filters.leadId ? { leadId: filters.leadId } : {}), ...(filters.dealId ? { dealId: filters.dealId } : {}) }, orderBy: { createdAt: 'desc' }, take: 100 })
}

export async function createActivity(input: any, rootShopId: string, actorId: string) {
  const type = validateEnum(input.type, ACTIVITY_TYPES, 'ประเภทกิจกรรม') ?? CrmActivityType.NOTE
  const body = clean(input.body)
  if (!body) throw new BusinessError('กรุณากรอกรายละเอียดกิจกรรม')
  const memberId = clean(input.memberId)
  const vehicleId = clean(input.vehicleId)
  const leadId = clean(input.leadId)
  const dealId = clean(input.dealId)
  const jobId = clean(input.jobId)
  await ensureMember(prisma, rootShopId, memberId)
  if (vehicleId) await ensureVehicle(prisma, rootShopId, vehicleId)
  await ensureLead(prisma, rootShopId, leadId)
  await ensureDeal(prisma, rootShopId, dealId)
  if (jobId) {
    const job = await prisma.job.findFirst({ where: { id: jobId, OR: [{ shopId: rootShopId }, { shop: { parentId: rootShopId } }] }, select: { id: true } })
    if (!job) throw new BusinessError('ไม่พบงาน', 404)
  }
  return prisma.crmActivity.create({ data: { rootShopId, memberId, vehicleId, leadId, dealId, jobId, type: type as CrmActivityType, body, dueAt: input.dueAt ? new Date(input.dueAt) : null, createdBy: actorId } })
}

export function softDeleteCrmEntity(model: SoftDeleteModel, id: string, actorId: string) {
  return runTransaction(tx => softDeleteById(tx, model, id, actorId))
}
