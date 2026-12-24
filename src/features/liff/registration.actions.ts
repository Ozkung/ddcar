'use server'

import { headers } from 'next/headers'
import { prisma } from '@/lib/prisma'
import { getRootShopId } from '@/lib/shopHierarchy'
import { clientIp, rateLimit } from '@/lib/rate-limit'
import { PERMISSIONS, hasAnyPermission } from '@/features/rbac/permissions'
import { getCurrentAccess } from '@/features/rbac/rbac.service'
import { BusinessError } from '@/features/shared/transactions'
import { normalizeEmail, normalizePhone, normalizeVin } from '@/lib/normalize'
import { createOrLinkMemberFromLiff, upsertVehicleForMember } from '@/features/crm/customer.service'
import { verifyLineIdToken } from './line-verify'
import { issueLiffToken, readLiffToken, type LiffTokenClaims } from './session'

export type RegistrationInput = {
  shopCode: string
  idToken: string
  firstName: string
  lastName: string
  birthDate: string
  email: string
  phone: string
  pdpaAccepted: boolean
  touAccepted: boolean
}
export type VehicleInput = { licensePlate: string; vehicleMake: string; vehicleModel: string; vehicleYear?: number; vin?: string }

export type LiffProfile = {
  shopCode: string
  customerName: string
  firstName: string
  lastName: string
  birthDate: string
  email: string
  phone: string
}
/** What the browser stores. The token is the only part the server trusts back. */
export type LiffSession = { token: string; profile: LiffProfile }

function failure(error: unknown): { ok: false; error: string } {
  if (error instanceof BusinessError) return { ok: false, error: error.message }
  console.error('[liff]', error)
  return { ok: false, error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' }
}

function toIsoDate(value: Date | null): string {
  return value ? value.toISOString().slice(0, 10) : ''
}

/** This action is reachable without any session, so bound how often it runs. */
async function throttle(bucket: string, max: number, windowMs: number) {
  const ip = clientIp(await headers())
  if (!rateLimit(`${bucket}:${ip}`, max, windowMs).allowed) {
    throw new BusinessError('ลองใหม่อีกครั้งภายหลัง', 429)
  }
}

async function resolveShop(shopCode: string) {
  const code = shopCode?.trim()
  if (!code) throw new BusinessError('ไม่พบข้อมูลร้าน', 404)
  const shop = await prisma.shop.findUnique({ where: { refCode: code }, select: { id: true } })
  if (!shop) throw new BusinessError('ไม่พบข้อมูลร้าน', 404)
  // Walk the whole branch chain: a two-level "parentId ?? id" guess files members
  // under the wrong root for shops nested three or more levels deep.
  const rootShopId = await getRootShopId(shop.id)
  return { shopId: shop.id, rootShopId, shopCode: code }
}

async function buildSession(claims: LiffTokenClaims, shopCode: string, member: {
  name: string; firstName: string | null; lastName: string | null
  birthDate: Date | null; email: string | null; phone: string
}): Promise<LiffSession> {
  return {
    token: await issueLiffToken(claims),
    profile: {
      shopCode,
      customerName: member.name,
      firstName: member.firstName ?? '',
      lastName: member.lastName ?? '',
      birthDate: toIsoDate(member.birthDate),
      email: member.email ?? '',
      phone: member.phone,
    },
  }
}

/**
 * Restores an existing customer's session straight from their LINE identity, so
 * a returning visitor never has to re-type the registration form.
 */
export async function resumeLiffSession(input: { shopCode: string; idToken: string }): Promise<
  | { ok: true; session: LiffSession }
  | { ok: false; error: string; reason?: 'NOT_REGISTERED' }
> {
  try {
    await throttle('liff-resume', 60, 10 * 60 * 1000)
    const shop = await resolveShop(input.shopCode)
    const { lineUserId } = await verifyLineIdToken(input.idToken, shop.shopId)

    const member = await prisma.member.findFirst({
      where: { rootShopId: shop.rootShopId, lineUserId, deletedAt: null, isActive: true },
      select: { id: true, name: true, firstName: true, lastName: true, birthDate: true, email: true, phone: true },
    })
    const registration = member
      ? await prisma.liffRegistration.findFirst({
        where: { memberId: member.id, shopId: shop.shopId, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      })
      : null
    if (!member || !registration) {
      return { ok: false as const, error: 'ยังไม่ได้ลงทะเบียน', reason: 'NOT_REGISTERED' as const }
    }

    const session = await buildSession(
      { registrationId: registration.id, memberId: member.id, lineUserId, shopId: shop.shopId, rootShopId: shop.rootShopId },
      shop.shopCode,
      member,
    )
    return { ok: true as const, session }
  } catch (error) {
    return failure(error)
  }
}

export async function submitLiffRegistration(
  input: RegistrationInput,
): Promise<{ ok: true; session: LiffSession } | { ok: false; error: string }> {
  try {
    await throttle('liff-register', 10, 60 * 60 * 1000)
    const firstName = input.firstName?.trim()
    const lastName = input.lastName?.trim()
    const email = normalizeEmail(input.email)
    const phone = normalizePhone(input.phone)
    const birthDate = new Date(`${input.birthDate}T00:00:00.000Z`)
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(input.birthDate || '') &&
      !Number.isNaN(birthDate.getTime()) && birthDate.toISOString().slice(0, 10) === input.birthDate &&
      birthDate >= new Date('1900-01-01T00:00:00Z') && birthDate <= new Date()
    if (!firstName || !lastName || firstName.length > 100 || lastName.length > 100 ||
      !phone || phone.length < 9 || phone.length > 15 || !email || email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !validDate) {
      return { ok: false as const, error: 'กรุณากรอกข้อมูลให้ถูกต้อง' }
    }
    if (input.pdpaAccepted !== true || input.touAccepted !== true) {
      return { ok: false as const, error: 'กรุณายอมรับ PDPA และ TOU' }
    }

    const shop = await resolveShop(input.shopCode)
    // The LINE user id comes from LINE itself, never from the submitted payload.
    const { lineUserId } = await verifyLineIdToken(input.idToken, shop.shopId)

    const customerName = `${firstName} ${lastName}`
    const acceptedAt = new Date()

    const result = await prisma.$transaction(async (tx) => {
      const linked = await createOrLinkMemberFromLiff(tx, {
        rootShopId: shop.rootShopId, lineUserId, name: customerName, firstName, lastName,
        phone, email, birthDate, pdpaAcceptedAt: acceptedAt, termsAcceptedAt: acceptedAt,
      })
      const registration = await tx.liffRegistration.create({
        data: {
          shopId: shop.shopId, lineUserId, customerName, firstName, lastName, birthDate, email, phone,
          pdpaAcceptedAt: acceptedAt, touAcceptedAt: acceptedAt, memberId: linked.member.id,
        },
      })
      return { registrationId: registration.id, member: linked.member }
    })

    const session = await buildSession(
      {
        registrationId: result.registrationId, memberId: result.member.id,
        lineUserId, shopId: shop.shopId, rootShopId: shop.rootShopId,
      },
      shop.shopCode,
      result.member,
    )
    return { ok: true as const, session }
  } catch (error) {
    return failure(error)
  }
}

function vehicleData(input: VehicleInput) {
  const licensePlate = input.licensePlate?.trim()
  const vehicleMake = input.vehicleMake?.trim()
  const vehicleModel = input.vehicleModel?.trim()
  const vin = input.vin?.trim() || undefined
  const vinNorm = normalizeVin(vin)
  if (!licensePlate || !vehicleMake || !vehicleModel || [licensePlate, vehicleMake, vehicleModel].some(v => v.length > 100)) return null
  if (input.vehicleYear != null && (!Number.isInteger(input.vehicleYear) || input.vehicleYear < 1900 || input.vehicleYear > new Date().getFullYear() + 1)) return null
  if (vin && vin.length > 40) return null
  return { licensePlate, vehicleMake, vehicleModel, vehicleYear: input.vehicleYear ?? null, vin: vinNorm ?? vin ?? null }
}

async function saveVehicle(registrationId: string, memberId: string | null, rootShopId: string, data: NonNullable<ReturnType<typeof vehicleData>>, source: 'CUSTOMER' | 'SHOP') {
  try {
    const vehicle = await prisma.$transaction(async (tx) => {
      let crmVehicleId: string | null = null
      if (memberId) {
        const v = await upsertVehicleForMember(tx, { rootShopId, memberId, plateRaw: data.licensePlate, vin: data.vin, brand: data.vehicleMake, model: data.vehicleModel, year: data.vehicleYear })
        crmVehicleId = v.id
      }
      return tx.liffVehicle.create({ data: { registrationId, licensePlate: data.licensePlate, vehicleMake: data.vehicleMake, vehicleModel: data.vehicleModel, vehicleYear: data.vehicleYear, vin: data.vin, vehicleId: crmVehicleId, source } })
    })
    return { ok: true as const, vehicle }
  } catch (error) {
    return failure(error)
  }
}

/** Confirms the signed token still points at a live registration. */
async function requireRegistration(token: string) {
  const claims = await readLiffToken(token)
  const registration = await prisma.liffRegistration.findFirst({
    where: { id: claims.registrationId, shopId: claims.shopId, deletedAt: null },
    select: { id: true, memberId: true },
  })
  if (!registration) throw new BusinessError('ไม่พบข้อมูลการลงทะเบียน', 404)
  return { claims, registration }
}

export async function addCustomerVehicle(token: string, input: VehicleInput) {
  try {
    const data = vehicleData(input)
    if (!data) return { ok: false as const, error: 'กรุณากรอกข้อมูลรถให้ถูกต้อง' }
    const { claims, registration } = await requireRegistration(token)
    return saveVehicle(registration.id, registration.memberId, claims.rootShopId, data, 'CUSTOMER')
  } catch (error) {
    return failure(error)
  }
}

export async function listCustomerVehicles(token: string) {
  const { registration } = await requireRegistration(token)
  return prisma.liffVehicle.findMany({
    where: { registrationId: registration.id, deletedAt: null },
    orderBy: { createdAt: 'desc' },
  })
}

/* ─── Shop-side (staff, authenticated with NextAuth) ───────────────────────── */

/** Staff-side lookups return customer PII, so they need a CRM permission. */
const SHOP_SIDE_PERMISSIONS = [
  PERMISSIONS.CRM_CUSTOMERS_MANAGE,
  PERMISSIONS.CRM_VEHICLES_MANAGE,
] as const

async function requireShopAccess() {
  const access = await getCurrentAccess()
  if (!access || !hasAnyPermission(access, SHOP_SIDE_PERMISSIONS)) return null
  return access
}

export async function searchShopRegistrations(phone: string) {
  const access = await requireShopAccess()
  if (!access || phone.trim().length < 4) return []
  const phoneNorm = normalizePhone(phone) ?? phone.replace(/[\s-]/g, '')
  return prisma.liffRegistration.findMany({
    where: { shopId: access.shopId, deletedAt: null, OR: [{ phone: { contains: phoneNorm } }, { phone: { contains: phone.replace(/[\s-]/g, '') } }] },
    select: { id: true, customerName: true, phone: true },
    orderBy: { createdAt: 'desc' }, take: 20,
  })
}

export async function addShopVehicle(registrationId: string, input: VehicleInput) {
  try {
    const access = await requireShopAccess()
    if (!access) return { ok: false as const, error: 'ไม่มีสิทธิ์ดำเนินการ' }
    const registration = await prisma.liffRegistration.findFirst({
      where: { id: registrationId, shopId: access.shopId, deletedAt: null },
      select: { id: true, memberId: true, shopId: true },
    })
    const data = vehicleData(input)
    if (!registration || !data) return { ok: false as const, error: 'ไม่พบข้อมูลหรือข้อมูลรถไม่ถูกต้อง' }
    const rootShopId = await getRootShopId(registration.shopId)
    return saveVehicle(registration.id, registration.memberId, rootShopId, data, 'SHOP')
  } catch (error) {
    return failure(error)
  }
}
