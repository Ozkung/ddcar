import { prisma } from '@/lib/prisma'
import { BusinessError, runTransaction, type Transaction } from '@/features/shared/transactions'
import { formatPlaceholderVehicleKey, normalizeEmail, normalizePhone, normalizePlate, normalizeVin } from '@/lib/normalize'

export type Db = Transaction | typeof prisma

export async function findMemberForLiffLink(tx: Transaction, input: { rootShopId: string; lineUserId?: string | null; phoneNorm?: string | null; emailNorm?: string | null }) {
  if (input.lineUserId) {
    const byLine = await tx.member.findFirst({ where: { rootShopId: input.rootShopId, lineUserId: input.lineUserId, deletedAt: null } })
    if (byLine) return { member: byLine, matchedBy: 'line' as const }
  }
  if (input.phoneNorm && input.emailNorm) {
    const byPhoneEmail = await tx.member.findFirst({
      where: { rootShopId: input.rootShopId, phoneNorm: input.phoneNorm, emailNorm: input.emailNorm, deletedAt: null },
    })
    if (byPhoneEmail) return { member: byPhoneEmail, matchedBy: 'phone_email' as const }
  }
  return { member: null, matchedBy: null }
}

export async function createOrLinkMemberFromLiff(tx: Transaction, input: {
  rootShopId: string; lineUserId?: string | null; name: string; firstName?: string | null; lastName?: string | null;
  phone?: string | null; email?: string | null; birthDate?: Date | null; pdpaAcceptedAt?: Date | null; termsAcceptedAt?: Date | null;
}) {
  const phoneNorm = normalizePhone(input.phone)
  const emailNorm = normalizeEmail(input.email)
  const lineUserId = input.lineUserId?.trim() || null
  const found = await findMemberForLiffLink(tx, { rootShopId: input.rootShopId, lineUserId, phoneNorm, emailNorm })

  if (found.member) {
    const member = await tx.member.update({
      where: { id: found.member.id },
      data: {
        lineUserId: lineUserId ?? found.member.lineUserId,
        firstName: found.member.firstName ?? input.firstName ?? null,
        lastName: found.member.lastName ?? input.lastName ?? null,
        name: found.member.name || input.name,
        phone: found.member.phone || input.phone || '',
        phoneNorm: found.member.phoneNorm ?? phoneNorm,
        email: found.member.email ?? input.email ?? null,
        emailNorm: found.member.emailNorm ?? emailNorm,
        birthDate: found.member.birthDate ?? input.birthDate ?? null,
        pdpaConsentAt: found.member.pdpaConsentAt ?? input.pdpaAcceptedAt ?? null,
        marketingConsentAt: found.member.marketingConsentAt ?? null,
        consentVersion: found.member.consentVersion,
        source: found.member.source ?? 'LINE_LIFF',
      },
    })
    return { member, created: false, matchedBy: found.matchedBy, conflictCandidate: false }
  }

  let conflictCandidate = false
  if (phoneNorm) {
    const samePhone = await tx.member.findFirst({ where: { rootShopId: input.rootShopId, phoneNorm, deletedAt: null }, select: { id: true } })
    if (samePhone) conflictCandidate = true
  }

  const member = await tx.member.create({
    data: {
      rootShopId: input.rootShopId,
      name: input.name,
      firstName: input.firstName ?? null,
      lastName: input.lastName ?? null,
      phone: input.phone?.trim() || '',
      phoneNorm,
      email: input.email ?? null,
      emailNorm,
      lineUserId,
      birthDate: input.birthDate ?? null,
      source: 'LINE_LIFF',
      status: 'ACTIVE',
      pdpaConsentAt: input.pdpaAcceptedAt ?? null,
      marketingConsentAt: null,
    },
  })

  if (conflictCandidate) {
    await tx.crmActivity.create({
      data: {
        rootShopId: input.rootShopId,
        memberId: member.id,
        type: 'SYSTEM',
        body: 'พบบัญชีที่มีเบอร์เดียวกันแต่ยืนยันอีเมลไม่ตรงกัน กรุณาตรวจสอบและรวมลูกค้า',
        meta: { reason: 'PHONE_MATCH_EMAIL_MISMATCH', phoneNorm, emailNorm },
      },
    })
  }

  return { member, created: true, matchedBy: null, conflictCandidate }
}

export async function nextVehicleKey(tx: Transaction, rootShopId: string) {
  const counter = await tx.vehicleKeyCounter.upsert({
    where: { rootShopId },
    create: { rootShopId, value: 1 },
    update: { value: { increment: 1 } },
    select: { value: true },
  })
  return formatPlaceholderVehicleKey(counter.value)
}

export async function upsertVehicleForMember(tx: Transaction, input: {
  rootShopId: string; memberId: string; plateRaw?: string | null; vin?: string | null; brand?: string | null; model?: string | null; year?: number | null; createdBy?: string | null;
}) {
  const plateNorm = normalizePlate(input.plateRaw)
  const vinNorm = normalizeVin(input.vin)
  let vehicle = null as any
  if (vinNorm) {
    vehicle = await tx.vehicle.findFirst({ where: { rootShopId: input.rootShopId, vinNorm, deletedAt: null } })
  }
  if (!vehicle && plateNorm) {
    vehicle = await tx.vehicle.findFirst({ where: { rootShopId: input.rootShopId, plateNorm, deletedAt: null } })
  }
  if (!vehicle) {
    const vehicleKey = vinNorm ?? await nextVehicleKey(tx, input.rootShopId)
    vehicle = await tx.vehicle.create({
      data: {
        rootShopId: input.rootShopId,
        plateRaw: input.plateRaw?.trim() || null,
        plateNorm,
        vin: input.vin?.trim() || null,
        vinNorm,
        vehicleKey,
        identityType: vinNorm ? 'REAL_VIN' : 'PLACEHOLDER',
        brand: input.brand?.trim() || null,
        model: input.model?.trim() || null,
        year: input.year ?? null,
        currentOwnerId: input.memberId,
      },
    })
  } else {
    const nextVinNorm = vehicle.vinNorm ?? vinNorm
    const nextVin = vehicle.vin ?? (input.vin?.trim() || null)
    if (vinNorm && !vehicle.vinNorm) {
      const conflict = await tx.vehicle.findFirst({ where: { rootShopId: input.rootShopId, vinNorm, deletedAt: null, NOT: { id: vehicle.id } }, select: { id: true } })
      if (conflict) throw new BusinessError('เลขตัวถัง (VIN) นี้ถูกใช้กับรถคันอื่นแล้ว')
    }
    vehicle = await tx.vehicle.update({
      where: { id: vehicle.id },
      data: {
        plateRaw: vehicle.plateRaw ?? input.plateRaw?.trim() ?? null,
        plateNorm: vehicle.plateNorm ?? plateNorm,
        vin: nextVin,
        vinNorm: nextVinNorm,
        vehicleKey: nextVinNorm ?? vehicle.vehicleKey,
        identityType: nextVinNorm ? 'REAL_VIN' : vehicle.identityType,
        brand: vehicle.brand ?? input.brand?.trim() ?? null,
        model: vehicle.model ?? input.model?.trim() ?? null,
        year: vehicle.year ?? input.year ?? null,
        currentOwnerId: vehicle.currentOwnerId ?? input.memberId,
      },
    })
  }

  const existingOwnership = await tx.memberVehicle.findFirst({ where: { memberId: input.memberId, vehicleId: vehicle.id, isCurrent: true, deletedAt: null } })
  if (!existingOwnership) {
    await tx.memberVehicle.create({ data: { memberId: input.memberId, vehicleId: vehicle.id, role: 'OWNER', isCurrent: vehicle.currentOwnerId === input.memberId, createdBy: input.createdBy ?? null } })
    if (!vehicle.currentOwnerId) {
      await tx.vehicle.update({ where: { id: vehicle.id }, data: { currentOwnerId: input.memberId } })
      await tx.memberVehicle.updateMany({ where: { vehicleId: vehicle.id, memberId: input.memberId, deletedAt: null }, data: { isCurrent: true } })
    }
  }
  return vehicle
}

export async function assertVehicleReadyForJob(tx: Transaction, rootShopId: string, vehicleId: string) {
  const vehicle = await tx.vehicle.findFirst({ where: { id: vehicleId, rootShopId, deletedAt: null } })
  if (!vehicle) throw new BusinessError('ไม่พบรถที่เลือก', 404)
  if (vehicle.identityType !== 'REAL_VIN' || !vehicle.vinNorm) {
    throw new BusinessError('กรุณากรอกเลขตัวถัง (VIN) ของรถก่อนออกใบงาน/ใบราคา')
  }
  return vehicle
}

export async function transferVehicleOwner(tx: Transaction, input: { rootShopId: string; vehicleId: string; toMemberId: string; actorId: string; note?: string | null }) {
  const vehicle = await tx.vehicle.findFirst({ where: { id: input.vehicleId, rootShopId: input.rootShopId, deletedAt: null } })
  if (!vehicle) throw new BusinessError('ไม่พบรถ', 404)
  const toMember = await tx.member.findFirst({ where: { id: input.toMemberId, rootShopId: input.rootShopId, deletedAt: null, isActive: true }, select: { id: true } })
  if (!toMember) throw new BusinessError('ไม่พบลูกค้าที่จะโอนรถให้', 404)
  if (vehicle.currentOwnerId === input.toMemberId) return vehicle

  const fromOwnerId = vehicle.currentOwnerId
  await tx.memberVehicle.updateMany({ where: { vehicleId: vehicle.id, isCurrent: true, deletedAt: null }, data: { isCurrent: false, toAt: new Date() } })
  await tx.memberVehicle.create({ data: { vehicleId: vehicle.id, memberId: input.toMemberId, role: 'OWNER', isCurrent: true, createdBy: input.actorId, note: input.note ?? null } })
  const updated = await tx.vehicle.update({ where: { id: vehicle.id }, data: { currentOwnerId: input.toMemberId } })
  await tx.crmActivity.create({
    data: { rootShopId: input.rootShopId, memberId: input.toMemberId, vehicleId: vehicle.id, type: 'VEHICLE_TRANSFER', body: input.note ?? 'โอนเจ้าของรถ', createdBy: input.actorId, meta: { fromOwnerId, toOwnerId: input.toMemberId } },
  })
  return updated
}
