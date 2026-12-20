'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'

export type RegistrationInput = {
  shopCode: string
  firstName: string
  lastName: string
  birthDate: string
  email: string
  phone: string
  pdpaAccepted: boolean
  touAccepted: boolean
}
export type VehicleInput = { licensePlate: string; vehicleMake: string; vehicleModel: string; vehicleYear?: number }
export type LiffSession = {
  registrationId: string
  shopCode: string
  customerName: string
  firstName: string
  lastName: string
  birthDate: string
  email: string
  phone: string
}

export async function submitLiffRegistration(input: RegistrationInput) {
  const firstName = input.firstName?.trim()
  const lastName = input.lastName?.trim()
  const email = input.email?.trim().toLowerCase()
  const phone = input.phone?.replace(/[\s-]/g, '')
  const birthDate = new Date(`${input.birthDate}T00:00:00.000Z`)
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(input.birthDate || '') &&
    !Number.isNaN(birthDate.getTime()) && birthDate.toISOString().slice(0, 10) === input.birthDate &&
    birthDate >= new Date('1900-01-01T00:00:00Z') && birthDate <= new Date()
  if (!firstName || !lastName || firstName.length > 100 || lastName.length > 100 ||
    !/^\+?\d{8,15}$/.test(phone || '') || !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !validDate) {
    return { ok: false as const, error: 'กรุณาตรวจสอบข้อมูลส่วนตัวให้ครบถ้วน' }
  }
  if (input.pdpaAccepted !== true || input.touAccepted !== true) {
    return { ok: false as const, error: 'กรุณารับทราบ PDPA และยอมรับ TOU' }
  }
  const shop = await prisma.shop.findUnique({ where: { refCode: input.shopCode }, select: { id: true } })
  if (!shop) return { ok: false as const, error: 'ไม่พบอู่ที่ระบุ' }
  const customerName = `${firstName} ${lastName}`
  const acceptedAt = new Date()
  const registration = await prisma.liffRegistration.create({ data: {
    shopId: shop.id, customerName, firstName, lastName, birthDate, email, phone,
    pdpaAcceptedAt: acceptedAt, touAcceptedAt: acceptedAt,
  } })
  return { ok: true as const, session: {
    registrationId: registration.id, shopCode: input.shopCode, customerName,
    firstName, lastName, birthDate: input.birthDate, email, phone,
  } }
}

function vehicleData(input: VehicleInput) {
  const licensePlate = input.licensePlate?.trim()
  const vehicleMake = input.vehicleMake?.trim()
  const vehicleModel = input.vehicleModel?.trim()
  if (!licensePlate || !vehicleMake || !vehicleModel || [licensePlate, vehicleMake, vehicleModel].some(v => v.length > 100)) return null
  if (input.vehicleYear != null && (!Number.isInteger(input.vehicleYear) || input.vehicleYear < 1900 || input.vehicleYear > new Date().getFullYear() + 1)) return null
  return { licensePlate, vehicleMake, vehicleModel, vehicleYear: input.vehicleYear ?? null }
}

export async function addCustomerVehicle(registrationId: string, shopCode: string, input: VehicleInput) {
  const data = vehicleData(input)
  if (!data) return { ok: false as const, error: 'กรุณากรอกข้อมูลรถให้ถูกต้อง' }
  const registration = await prisma.liffRegistration.findFirst({ where: { id: registrationId, shop: { refCode: shopCode } }, select: { id: true } })
  if (!registration) return { ok: false as const, error: 'กรุณาลงทะเบียนข้อมูลส่วนตัวก่อน' }
  return saveVehicle(registration.id, data, 'CUSTOMER')
}

async function saveVehicle(registrationId: string, data: NonNullable<ReturnType<typeof vehicleData>>, source: 'CUSTOMER' | 'SHOP') {
  try {
    const vehicle = await prisma.liffVehicle.create({ data: { registrationId, ...data, source } })
    return { ok: true as const, vehicle }
  } catch {
    return { ok: false as const, error: 'บันทึกไม่ได้ กรุณาตรวจสอบทะเบียนรถ' }
  }
}

export async function listCustomerVehicles(registrationId: string, shopCode: string) {
  return prisma.liffVehicle.findMany({
    where: { registrationId, registration: { shop: { refCode: shopCode } } },
    orderBy: { createdAt: 'desc' },
  })
}

export async function searchShopRegistrations(phone: string) {
  const session = await auth()
  if (!session?.user?.shopId || phone.trim().length < 4) return []
  return prisma.liffRegistration.findMany({
    where: { shopId: session.user.shopId, phone: { contains: phone.replace(/[\s-]/g, '') } },
    select: { id: true, customerName: true, phone: true },
    orderBy: { createdAt: 'desc' }, take: 20,
  })
}

export async function addShopVehicle(registrationId: string, input: VehicleInput) {
  const session = await auth()
  if (!session?.user?.shopId) return { ok: false as const, error: 'กรุณาเข้าสู่ระบบ' }
  const registration = await prisma.liffRegistration.findFirst({ where: { id: registrationId, shopId: session.user.shopId }, select: { id: true } })
  const data = vehicleData(input)
  if (!registration || !data) return { ok: false as const, error: 'กรุณาเลือกลูกค้าที่ลงทะเบียนแล้วและกรอกข้อมูลรถ' }
  return saveVehicle(registration.id, data, 'SHOP')
}
