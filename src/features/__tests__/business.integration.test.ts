import { randomInt, randomUUID } from 'crypto'

const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip

integration('job, stock and loyalty transactions (PostgreSQL)', () => {
  let prisma: typeof import('@/lib/prisma').prisma
  let jobs: typeof import('@/features/jobs/job.service')
  let points: typeof import('@/features/members/points.service')
  let transfers: typeof import('@/features/stock/stock-transfer.service')
  let status: typeof import('@/features/jobs/job-status').JOB_STATUS
  let fixture: { shopId: string; staffId: string; destinationId: string; memberId: string; otherId: string; thirdId: string; rewardId: string; itemId: string; vehicleId: string; date: string }

  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
    prisma = (await import('@/lib/prisma')).prisma
    jobs = await import('@/features/jobs/job.service')
    points = await import('@/features/members/points.service')
    transfers = await import('@/features/stock/stock-transfer.service')
    status = (await import('@/features/jobs/job-status')).JOB_STATUS
  })

  beforeEach(async () => {
    const shop = await prisma.shop.create({ data: { name: 'Integration shop', refCode: randomUUID() } })
    const shopAdminRole = await prisma.role.findFirstOrThrow({ where: { code: 'SHOP_ADMIN', shopId: null } })
    const staff = await prisma.user.create({ data: { shopId: shop.id, name: 'Staff', email: randomUUID(), password: 'test', roleId: shopAdminRole.id } })
    const destination = await prisma.shop.create({ data: { name: 'Destination', refCode: randomUUID(), parentId: shop.id } })
    const members = await Promise.all(['one', 'two', 'three'].map(phone =>
      prisma.member.create({ data: { rootShopId: shop.id, name: phone, phone, pointsBalance: phone === 'one' ? 100 : 0 } })))
    const reward = await prisma.reward.create({ data: { rootShopId: shop.id, name: 'Reward', pointsCost: 80, stock: 2 } })
    const item = await prisma.stockItem.create({ data: { shopId: shop.id, name: 'Filter', category: 'Parts', unit: 'piece', quantity: 5, costPrice: 100 } })
    const vin = randomUUID().replace(/-/g, '').toUpperCase().slice(0, 17)
    const vehicle = await prisma.vehicle.create({ data: {
      rootShopId: shop.id, vehicleKey: `TEST-${randomUUID()}`, identityType: 'REAL_VIN',
      plateRaw: 'TEST', plateNorm: 'TEST', vin, vinNorm: vin, currentOwnerId: members[0].id,
    } })
    fixture = { shopId: shop.id, staffId: staff.id, destinationId: destination.id, memberId: members[0].id, otherId: members[1].id,
      thirdId: members[2].id, rewardId: reward.id, itemId: item.id, vehicleId: vehicle.id, date: `${randomInt(3000, 9000)}-01-01` }
  })

  afterEach(async () => {
    if (!fixture) return
    const { shopId, staffId, destinationId, memberId, otherId, thirdId, rewardId, vehicleId, date } = fixture
    const memberIds = [memberId, otherId, thirdId]
    await prisma.pointTransaction.deleteMany({ where: { memberId: { in: memberIds } } })
    // Reverts leave a STATUS_CHANGE audit row that references the shop, job and member.
    await prisma.crmActivity.deleteMany({ where: { rootShopId: shopId } })
    await prisma.rewardRedemption.deleteMany({ where: { memberId: { in: memberIds } } })
    await prisma.job.deleteMany({ where: { shopId } })
    await prisma.vehicle.delete({ where: { id: vehicleId } })
    const items = await prisma.stockItem.findMany({ where: { shopId: { in: [shopId, destinationId] } }, select: { id: true } })
    await prisma.stockTransfer.deleteMany({ where: { fromShopId: shopId } })
    await prisma.stockAdjustLog.deleteMany({ where: { stockItemId: { in: items.map(i => i.id) } } })
    await prisma.stockItem.deleteMany({ where: { shopId: { in: [shopId, destinationId] } } })
    await prisma.reward.delete({ where: { id: rewardId } })
    await prisma.member.deleteMany({ where: { id: { in: memberIds } } })
    // Counter rows are shared by date and are intentionally retained.
    void date
    await prisma.user.delete({ where: { id: staffId } })
    await prisma.shop.delete({ where: { id: destinationId } })
    await prisma.shop.delete({ where: { id: shopId } })
  })

  afterAll(async () => { if (prisma) await prisma.$disconnect() })

  function input() {
    return { date: fixture.date, time: '10:00', customerName: 'Customer', phone: '123',
      licensePlate: 'TEST', vehicleId: fixture.vehicleId, odometer: 100, symptoms: [], cause: 'Service', totalPrice: 1000,
      status: status.approved, memberId: fixture.memberId, parts: [{ stockItemId: fixture.itemId, quantity: 2 }] }
  }

  it('allocates distinct job numbers for concurrent intake', async () => {
    const created = await Promise.all([1, 2, 3].map(() =>
      jobs.createJob(input(), fixture.shopId, fixture.staffId, fixture.shopId)))
    expect(new Set(created.map(job => job.jobNo)).size).toBe(3)
  })

  it('reserves on work, deducts and earns on delivery, and stays consistent under a double delivery', async () => {
    const job = await jobs.createJob(input(), fixture.shopId, fixture.staffId, fixture.shopId)
    await jobs.updateJob(job.id, { status: status.inProgress }, fixture.shopId, fixture.staffId, fixture.shopId)
    expect((await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })).reserved).toBe(2)
    // Two deliveries at once: whichever order they land in, the second finds
    // nothing left to move, so stock and points end up exactly once.
    await Promise.allSettled([1, 2].map(() =>
      jobs.updateJob(job.id, { status: status.delivered }, fixture.shopId, fixture.staffId, fixture.shopId)))
    const item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    expect([item.quantity, item.reserved]).toEqual([3, 0])
    expect(await prisma.pointTransaction.count({ where: { jobId: job.id, type: 'EARN' } })).toBe(1)
    expect((await prisma.member.findUniqueOrThrow({ where: { id: fixture.memberId } })).pointsBalance).toBe(110)
  })

  it('moves stock with the status in both directions', async () => {
    const stock = async () => {
      const item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
      return [item.quantity, item.reserved]
    }
    const balance = async () => (await prisma.member.findUniqueOrThrow({ where: { id: fixture.memberId } })).pointsBalance
    const set = (id: string, to: string) => jobs.updateJob(id, { status: to }, fixture.shopId, fixture.staffId, fixture.shopId)

    const job = await jobs.createJob({ ...input(), status: status.inProgress }, fixture.shopId, fixture.staffId, fixture.shopId)
    expect(await stock()).toEqual([5, 2])
    await set(job.id, status.cancelled)
    expect(await stock()).toEqual([5, 0])
    // Back to work: the reservation comes back.
    expect((await set(job.id, status.inProgress)).stockStatus).toBe('reserved')
    expect(await stock()).toEqual([5, 2])
    // Approved holds nothing.
    await set(job.id, status.approved)
    expect(await stock()).toEqual([5, 0])
    // Straight to delivered from approved: reserve and deduct in one go, points awarded.
    await set(job.id, status.delivered)
    expect(await stock()).toEqual([3, 0])
    expect(await balance()).toBe(110)
    // And all the way back: stock restored and released, points taken back.
    const reopened = await set(job.id, status.approved)
    expect(reopened.stockStatus).toBe('none')
    expect(await stock()).toEqual([5, 0])
    expect(await balance()).toBe(100)
    // The ledger keeps every step: one EARN, then the reversal.
    expect(await prisma.pointTransaction.count({ where: { jobId: job.id, type: 'EARN' } })).toBe(1)
    expect(await prisma.pointTransaction.count({ where: { jobId: job.id, type: 'ADJUST' } })).toBe(1)
  })

  it('edits anything on a delivered job: price re-levels points, a new part list swaps stock', async () => {
    const stock = async () => {
      const item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
      return [item.quantity, item.reserved]
    }
    const balance = async () => (await prisma.member.findUniqueOrThrow({ where: { id: fixture.memberId } })).pointsBalance
    const edit = (id: string, fields: Parameters<typeof jobs.updateJob>[1]) => jobs.updateJob(id, fields, fixture.shopId, fixture.staffId, fixture.shopId)

    const job = await jobs.createJob(input(), fixture.shopId, fixture.staffId, fixture.shopId)
    await edit(job.id, { status: status.delivered })
    expect(await balance()).toBe(110)
    expect(await stock()).toEqual([3, 0])

    // Text and schedule: no side effects.
    const fixed = await edit(job.id, { customerName: 'Corrected name', licensePlate: 'กข 1234', date: '2030-01-02' })
    expect([fixed.customerName, fixed.licensePlate, fixed.date, fixed.status]).toEqual(['Corrected name', 'กข 1234', '2030-01-02', status.delivered])

    // Price up and down: the member holds exactly what the current price earns.
    await edit(job.id, { totalPrice: 1500 })
    expect(await balance()).toBe(115)
    await edit(job.id, { totalPrice: 800 })
    expect(await balance()).toBe(108)
    expect(await prisma.pointTransaction.count({ where: { jobId: job.id, type: 'EARN' } })).toBe(1)
    expect(await stock()).toEqual([3, 0])

    // Fewer parts on a delivered job: the old two come back, the new one goes out.
    const swapped = await edit(job.id, { parts: [{ stockItemId: fixture.itemId, quantity: 1 }] })
    expect(swapped.stockStatus).toBe('deducted')
    expect(await stock()).toEqual([4, 0])

    // Back to completed: the one part is restored to a reservation, points withdrawn.
    const back = await edit(job.id, { status: status.completed })
    expect(back.stockStatus).toBe('reserved')
    expect(await stock()).toEqual([5, 1])
    expect(await balance()).toBe(100)

    // Delivered again at the new price.
    await edit(job.id, { status: status.delivered })
    expect(await stock()).toEqual([4, 0])
    expect(await balance()).toBe(108)

    const audit = await prisma.crmActivity.findMany({ where: { jobId: job.id, type: 'STATUS_CHANGE' }, orderBy: { createdAt: 'asc' } })
    expect(audit.map(a => (a.meta as { kind: string }).kind)).toEqual(['TRANSITION', 'PRICE_CHANGE', 'PRICE_CHANGE', 'TRANSITION', 'TRANSITION'])
  })

  it('refuses to take back points the member has already spent', async () => {
    const job = await jobs.createJob(input(), fixture.shopId, fixture.staffId, fixture.shopId)
    await jobs.updateJob(job.id, { status: status.delivered }, fixture.shopId, fixture.staffId, fixture.shopId)
    await points.transferPoints({ fromId: fixture.memberId, toId: fixture.otherId, amount: 105, rootShopId: fixture.shopId, userId: 'staff' })
    await expect(jobs.updateJob(job.id, { status: status.completed }, fixture.shopId, fixture.staffId, fixture.shopId))
      .rejects.toThrow('ใช้แต้ม')
    // Nothing moved: still delivered, stock still deducted.
    const after = await prisma.job.findUniqueOrThrow({ where: { id: job.id } })
    expect([after.status, after.stockStatus]).toEqual([status.delivered, 'deducted'])
  })

  it('leaves "ถ่ายงานออก" to the transfer flow', async () => {
    const job = await jobs.createJob(input(), fixture.shopId, fixture.staffId, fixture.shopId)
    await expect(jobs.updateJob(job.id, { status: status.transferred }, fixture.shopId, fixture.staffId, fixture.shopId))
      .rejects.toThrow('ถ่ายงานออก')
  })

  it('moves a job with no vehicle in the register along its lifecycle', async () => {
    // Created straight in the table, as every job was before the vehicle
    // register existed: no member, no vehicle, a price, an open status.
    const legacy = await prisma.job.create({ data: {
      jobNo: `LEGACY-${randomUUID().slice(0, 8)}`, shopId: fixture.shopId, createdBy: fixture.staffId,
      date: fixture.date, time: '09:00', customerName: '', phone: '', licensePlate: '', odometer: 0, symptoms: [],
      cause: 'Old job', totalPrice: 222, status: status.approved,
    } })
    try {
      expect((await jobs.updateJob(legacy.id, { status: status.inProgress }, fixture.shopId, fixture.staffId, fixture.shopId)).status).toBe(status.inProgress)
      const filled = await jobs.updateJob(legacy.id, { customerName: 'Late customer', phone: '0800000000', licensePlate: 'กข 9999' }, fixture.shopId, fixture.staffId, fixture.shopId)
      expect(filled.licensePlate).toBe('กข 9999')
      expect(filled.vehicleId).toBeNull()
      const delivered = await jobs.updateJob(legacy.id, { status: status.delivered }, fixture.shopId, fixture.staffId, fixture.shopId)
      expect([delivered.status, delivered.vehicleId]).toEqual([status.delivered, null])
    } finally {
      await prisma.crmActivity.deleteMany({ where: { jobId: legacy.id } })
      await prisma.job.delete({ where: { id: legacy.id } })
    }
  })

  it('writes every status change to the job activity log', async () => {
    const job = await jobs.createJob(input(), fixture.shopId, fixture.staffId, fixture.shopId)
    await jobs.updateJob(job.id, { status: status.inProgress }, fixture.shopId, fixture.staffId, fixture.shopId)
    await jobs.updateJob(job.id, { customerName: 'เปลี่ยนชื่อเฉย ๆ' }, fixture.shopId, fixture.staffId, fixture.shopId)
    await jobs.updateJob(job.id, { status: status.completed }, fixture.shopId, fixture.staffId, fixture.shopId)
    const log = await prisma.crmActivity.findMany({ where: { jobId: job.id, type: 'STATUS_CHANGE' }, orderBy: { createdAt: 'asc' } })
    expect(log.map(l => (l.meta as { from: string; to: string }).to)).toEqual([status.inProgress, status.completed])
    expect(log.every(l => l.createdBy === fixture.staffId)).toBe(true)
  })

  it('releases source reservations when a transferred job is accepted', async () => {
    const job = await jobs.createJob({ ...input(), status: status.inProgress }, fixture.shopId, fixture.staffId, fixture.shopId)
    const jobTransfers = await import('@/features/jobs/job-transfer.service')
    await jobTransfers.createJobTransfer(job.id, fixture.shopId, fixture.destinationId, fixture.staffId)
    await jobTransfers.resolveJobTransfer(job.id, 'accept', fixture.staffId)
    expect((await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })).reserved).toBe(0)
    expect((await prisma.job.findUniqueOrThrow({ where: { id: job.id } })).stockStatus).toBe('none')
  })

  it('prevents concurrent redemptions from spending the same points', async () => {
    const results = await Promise.allSettled([1, 2].map(() => points.redeemReward({
      memberId: fixture.memberId, rewardId: fixture.rewardId, rootShopId: fixture.shopId, userId: 'staff',
    })))
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    expect((await prisma.member.findUniqueOrThrow({ where: { id: fixture.memberId } })).pointsBalance).toBe(20)
    expect((await prisma.reward.findUniqueOrThrow({ where: { id: fixture.rewardId } })).stock).toBe(1)
    expect(await prisma.rewardRedemption.count({ where: { memberId: fixture.memberId } })).toBe(1)
  })

  it('keeps point transfers balanced under concurrent requests', async () => {
    const results = await Promise.allSettled([fixture.otherId, fixture.thirdId].map(toId => points.transferPoints({
      fromId: fixture.memberId, toId, amount: 80, rootShopId: fixture.shopId, userId: 'staff',
    })))
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    const members = await prisma.member.findMany({ where: { id: { in: [fixture.memberId, fixture.otherId, fixture.thirdId] } } })
    expect(members.reduce((sum, m) => sum + m.pointsBalance, 0)).toBe(100)
    expect(members.find(m => m.id === fixture.memberId)?.pointsBalance).toBe(20)
  })

  it('reserves stock once and moves it to the destination on receipt', async () => {
    const create = () => transfers.createStockTransfer({ fromShopId: fixture.shopId, toShopId: fixture.destinationId,
      type: 'BRANCH', deliveryDate: new Date(), userId: 'staff', items: [{ stockItemId: fixture.itemId, quantity: 4 }] })
    const results = await Promise.allSettled([create(), create()])
    const successes = results.filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof create>>> => r.status === 'fulfilled')
    expect(successes).toHaveLength(1)
    await transfers.finishStockTransfer(successes[0].value.id, 'DELIVERED', 'staff')
    const source = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    const destination = await prisma.stockItem.findFirstOrThrow({ where: { shopId: fixture.destinationId, name: 'Filter' } })
    expect([source.quantity, source.reserved, destination.quantity]).toEqual([1, 0, 4])
    await expect(transfers.finishStockTransfer(successes[0].value.id, 'DELIVERED', 'staff')).rejects.toThrow()
  })
})
