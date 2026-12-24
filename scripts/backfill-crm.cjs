const { PrismaClient } = require('@prisma/client')

const prisma = new PrismaClient()

function normalizePhone(value) {
  if (value == null) return null
  let digits = String(value).replace(/\D/g, '')
  if (!digits) return null
  if (digits.startsWith('66')) digits = `0${digits.slice(2)}`
  return digits || null
}

function normalizeEmail(value) {
  if (value == null) return null
  const email = String(value).trim().toLowerCase()
  return email || null
}

function normalizePlate(value) {
  if (value == null) return null
  const plate = String(value).trim().toUpperCase().replace(/\s+/g, '')
  return plate || null
}

function normalizeVin(value) {
  if (value == null) return null
  const vin = String(value).trim().toUpperCase()
  if (!vin || /^P\d+$/i.test(vin)) return null
  return vin
}

async function resolveRootShopId(shopId) {
  let current = await prisma.shop.findUnique({ where: { id: shopId }, select: { id: true, parentId: true } })
  if (!current) throw new Error(`Shop not found: ${shopId}`)
  let depth = 0
  while (current.parentId) {
    if (depth++ >= 20) throw new Error(`Shop hierarchy too deep: ${shopId}`)
    const parent = await prisma.shop.findUnique({ where: { id: current.parentId }, select: { id: true, parentId: true } })
    if (!parent) break
    current = parent
  }
  return current.id
}

async function nextPlaceholderKey(tx, rootShopId) {
  const counter = await tx.vehicleKeyCounter.upsert({
    where: { rootShopId },
    create: { rootShopId, value: 1 },
    update: { value: { increment: 1 } },
    select: { value: true },
  })
  return `P${String(counter.value).padStart(7, '0')}`
}

async function ensureOwnership(tx, vehicle, memberId) {
  const existing = await tx.memberVehicle.findFirst({
    where: { vehicleId: vehicle.id, memberId, deletedAt: null },
    select: { id: true, isCurrent: true },
  })
  if (existing) {
    if (!existing.isCurrent) {
      await tx.memberVehicle.updateMany({ where: { vehicleId: vehicle.id, isCurrent: true, deletedAt: null }, data: { isCurrent: false, toAt: new Date() } })
      await tx.memberVehicle.update({ where: { id: existing.id }, data: { isCurrent: true, toAt: null } })
      await tx.vehicle.update({ where: { id: vehicle.id }, data: { currentOwnerId: memberId } })
    }
    return
  }
  await tx.memberVehicle.create({ data: { memberId, vehicleId: vehicle.id, role: 'OWNER', isCurrent: true } })
  if (!vehicle.currentOwnerId) await tx.vehicle.update({ where: { id: vehicle.id }, data: { currentOwnerId: memberId } })
}

async function findOrCreateVehicle(tx, input) {
  const vinNorm = normalizeVin(input.vin)
  const plateNorm = normalizePlate(input.plate)
  let vehicle = null
  if (vinNorm) {
    vehicle = await tx.vehicle.findFirst({ where: { rootShopId: input.rootShopId, vinNorm, deletedAt: null } })
  }
  if (!vehicle && plateNorm) {
    vehicle = await tx.vehicle.findFirst({ where: { rootShopId: input.rootShopId, plateNorm, deletedAt: null } })
  }
  if (vehicle) {
    const update = {}
    if (!vehicle.vinNorm && vinNorm) {
      const conflict = await tx.vehicle.findFirst({ where: { rootShopId: input.rootShopId, vinNorm, deletedAt: null, NOT: { id: vehicle.id } }, select: { id: true } })
      if (!conflict) {
        update.vin = vinNorm
        update.vinNorm = vinNorm
        update.vehicleKey = vinNorm
        update.identityType = 'REAL_VIN'
      }
    }
    if (!vehicle.plateNorm && plateNorm) update.plateNorm = plateNorm
    if (!vehicle.currentOwnerId && input.memberId) update.currentOwnerId = input.memberId
    if (!vehicle.brand && input.brand) update.brand = input.brand
    if (!vehicle.model && input.model) update.model = input.model
    if (!vehicle.year && input.year) update.year = input.year
    if (Object.keys(update).length) vehicle = await tx.vehicle.update({ where: { id: vehicle.id }, data: update })
    return vehicle
  }
  const vehicleKey = vinNorm || await nextPlaceholderKey(tx, input.rootShopId)
  return tx.vehicle.create({
    data: {
      rootShopId: input.rootShopId,
      plateRaw: input.plate ? String(input.plate).trim() : null,
      plateNorm,
      vin: vinNorm,
      vinNorm,
      vehicleKey,
      identityType: vinNorm ? 'REAL_VIN' : 'PLACEHOLDER',
      brand: input.brand || null,
      model: input.model || null,
      year: input.year || null,
      currentOwnerId: input.memberId,
    },
  })
}

async function main() {
  const members = await prisma.member.findMany({ where: { deletedAt: null }, select: { id: true, phone: true, email: true } })
  for (const member of members) {
    await prisma.member.update({
      where: { id: member.id },
      data: { phoneNorm: normalizePhone(member.phone), emailNorm: normalizeEmail(member.email) },
    })
  }

  const registrations = await prisma.liffRegistration.findMany({
    where: { deletedAt: null, memberId: { not: null } },
    select: {
      id: true,
      shopId: true,
      memberId: true,
      shop: { select: { parentId: true } },
      vehicles: {
        where: { deletedAt: null },
        select: { id: true, licensePlate: true, vin: true, vehicleMake: true, vehicleModel: true, vehicleYear: true },
      },
    },
  })
  const rootShopCache = new Map()
  for (const registration of registrations) {
    const rootShopId = registration.shop.parentId || await resolveRootShopId(registration.shopId)
    rootShopCache.set(registration.shopId, rootShopId)
    for (const item of registration.vehicles) {
      await prisma.$transaction(async tx => {
        const vehicle = await findOrCreateVehicle(tx, {
          rootShopId,
          memberId: registration.memberId,
          plate: item.licensePlate,
          vin: item.vin,
          brand: item.vehicleMake,
          model: item.vehicleModel,
          year: item.vehicleYear,
        })
        await ensureOwnership(tx, vehicle, registration.memberId)
        await tx.liffVehicle.update({ where: { id: item.id }, data: { vehicleId: vehicle.id } })
      })
    }
  }

  const jobs = await prisma.job.findMany({
    where: { memberId: { not: null } },
    select: { id: true, memberId: true, shopId: true, licensePlate: true },
  })
  for (const job of jobs) {
    if (!normalizePlate(job.licensePlate)) continue
    const rootShopId = rootShopCache.get(job.shopId) || await resolveRootShopId(job.shopId)
    rootShopCache.set(job.shopId, rootShopId)
    await prisma.$transaction(async tx => {
      const vehicle = await findOrCreateVehicle(tx, {
        rootShopId,
        memberId: job.memberId,
        plate: job.licensePlate,
      })
      await ensureOwnership(tx, vehicle, job.memberId)
      const current = await tx.job.findUnique({ where: { id: job.id }, select: { vehicleId: true } })
      if (!current?.vehicleId) await tx.job.update({ where: { id: job.id }, data: { vehicleId: vehicle.id } })
    })
  }

  console.log(`Backfill CRM เสร็จ: ${members.length} members, ${registrations.length} registrations, ${jobs.length} jobs`)
}

main()
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
