const { PrismaClient } = require('@prisma/client')

const prisma = new PrismaClient()
const shopId = 'demo-ddreport-shop-v1'
const memberId = 'demo-ddreport-member-v1'
const jobId = 'demo-ddreport-job-v1'
const parts = [
  { id: 'demo-ddreport-oil-filter-v1', name: 'ไส้กรองน้ำมันเครื่อง (ตัวอย่าง)', category: 'เครื่องยนต์', unit: 'ชิ้น', quantity: 20, costPrice: 180 },
  { id: 'demo-ddreport-air-filter-v1', name: 'ไส้กรองอากาศ (ตัวอย่าง)', category: 'เครื่องยนต์', unit: 'ชิ้น', quantity: 15, costPrice: 250 },
  { id: 'demo-ddreport-brake-fluid-v1', name: 'น้ำมันเบรก (ตัวอย่าง)', category: 'เบรก', unit: 'ขวด', quantity: 10, costPrice: 120 },
]

async function seed() {
  await prisma.$transaction(async tx => {
    await tx.shop.upsert({
      where: { id: shopId },
      update: {},
      create: { id: shopId, refCode: 'DEMO01', name: 'อู่ตัวอย่าง DDReport' },
    })
    await tx.member.upsert({
      where: { id: memberId },
      update: {},
      create: { id: memberId, rootShopId: shopId, name: 'ลูกค้าตัวอย่าง', phone: '0000000000' },
    })
    for (const part of parts) {
      await tx.stockItem.upsert({ where: { id: part.id }, update: {}, create: { ...part, shopId } })
    }
    await tx.reward.upsert({
      where: { id: 'demo-ddreport-reward-v1' },
      update: {},
      create: { id: 'demo-ddreport-reward-v1', rootShopId: shopId, name: 'ส่วนลดค่าบริการ (ตัวอย่าง)', pointsCost: 100 },
    })
    if (!await tx.job.findUnique({ where: { id: jobId } })) {
      const date = new Date().toISOString().slice(0, 10)
      let jobNo
      do {
        const counter = await tx.jobNumberCounter.upsert({
          where: { date },
          create: { date, value: 1 },
          update: { value: { increment: 1 } },
        })
        jobNo = `DD-${date.replace(/-/g, '')}-${String(counter.value).padStart(3, '0')}`
      } while (await tx.job.findUnique({ where: { jobNo } }))
      await tx.job.create({ data: {
        id: jobId, jobNo, shopId, memberId, date, time: '10:00',
        customerName: 'ลูกค้าตัวอย่าง', phone: '0000000000', licensePlate: 'DEMO-001',
        odometer: 50000, symptoms: ['ระบบเครื่องยนต์'], cause: 'เปลี่ยนไส้กรอง',
        totalPrice: 850, status: 'ลูกค้าอนุมัติซ่อมแล้ว',
        jobParts: { create: { stockItemId: parts[0].id, quantity: 1 } },
      } })
    }
  })
  console.log('Seeded demo shop, member, stock, reward and job.')
}

seed().catch(error => {
  console.error(error)
  process.exitCode = 1
}).finally(() => prisma.$disconnect())
