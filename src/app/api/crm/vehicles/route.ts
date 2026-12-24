import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { normalizePlate, normalizeVin } from '@/lib/normalize'
import { nextVehicleKey } from '@/features/crm/customer.service'

export async function GET(req: NextRequest) {
  const authResult = await requireApiPermission([PERMISSIONS.CRM_CUSTOMERS_VIEW, PERMISSIONS.MEMBERS_VIEW, PERMISSIONS.JOBS_CREATE])
  if (!authResult.ok) return authResult.response
  const rootShopId = await getRootShopId(authResult.access.shopId)
  const memberId = req.nextUrl.searchParams.get('memberId')?.trim()
  const plate = normalizePlate(req.nextUrl.searchParams.get('plate'))
  const vehicles = await prisma.vehicle.findMany({
    where: { rootShopId, deletedAt: null, ...(memberId ? { owners: { some: { memberId, isCurrent: true, deletedAt: null } } } : {}), ...(plate ? { plateNorm: { contains: plate } } : {}) },
    include: { currentOwner: { select: { id: true, name: true, phone: true } } },
    orderBy: { createdAt: 'desc' }, take: 50,
  })
  return NextResponse.json(vehicles)
}

export async function POST(req: NextRequest) {
  const authResult = await requireApiPermission([PERMISSIONS.CRM_VEHICLES_MANAGE, PERMISSIONS.CRM_CUSTOMERS_MANAGE])
  if (!authResult.ok) return authResult.response
  const rootShopId = await getRootShopId(authResult.access.shopId)
  const body = await req.json()
  const memberId = String(body.memberId || '')
  if (!memberId) return NextResponse.json({ error: 'กรุณาระบุลูกค้า' }, { status: 422 })
  const member = await prisma.member.findFirst({ where: { id: memberId, rootShopId, deletedAt: null }, select: { id: true } })
  if (!member) return NextResponse.json({ error: 'ไม่พบลูกค้า' }, { status: 404 })
  const plateRaw = body.plate == null || String(body.plate).trim() === '' ? null : String(body.plate).trim()
  const vinRaw = body.vin == null || String(body.vin).trim() === '' ? null : String(body.vin).trim()
  const plateNorm = normalizePlate(plateRaw)
  const vinNorm = normalizeVin(vinRaw)
  if (!plateRaw && !vinNorm) return NextResponse.json({ error: 'กรุณากรอกทะเบียนหรือเลขตัวถัง' }, { status: 422 })
  const vehicle = await prisma.$transaction(async (tx) => {
    const existing = vinNorm ? await tx.vehicle.findFirst({ where: { rootShopId, vinNorm, deletedAt: null } }) : null
    if (existing) throw new Error('VIN_EXISTS')
    const vehicleKey = vinNorm ?? await nextVehicleKey(tx, rootShopId)
    const v = await tx.vehicle.create({ data: {
      rootShopId, plateRaw, plateNorm, vin: vinRaw, vinNorm, vehicleKey,
      identityType: vinNorm ? 'REAL_VIN' : 'PLACEHOLDER', brand: body.brand?.trim() || null, model: body.model?.trim() || null,
      year: body.year ? Number(body.year) : null, currentOwnerId: memberId,
    } })
    await tx.memberVehicle.create({ data: { memberId, vehicleId: v.id, role: 'OWNER', isCurrent: true, createdBy: authResult.access.userId } })
    await tx.crmActivity.create({ data: { rootShopId, memberId, vehicleId: v.id, type: 'SYSTEM', body: 'เพิ่มรถให้ลูกค้า', createdBy: authResult.access.userId } })
    return v
  }).catch((e) => {
    if (e instanceof Error && e.message === 'VIN_EXISTS') return null
    throw e
  })
  if (!vehicle) return NextResponse.json({ error: 'เลขตัวถังนี้มีอยู่แล้ว' }, { status: 409 })
  return NextResponse.json(vehicle, { status: 201 })
}
