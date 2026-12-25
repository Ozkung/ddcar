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

  it('reserves, deducts and earns once on delivery', async () => {
    const job = await jobs.createJob(input(), fixture.shopId, fixture.staffId, fixture.shopId)
    await jobs.updateJob(job.id, { status: status.inProgress }, fixture.shopId, fixture.staffId, fixture.shopId)
    expect((await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })).reserved).toBe(2)
    const results = await Promise.allSettled([1, 2].map(() =>
      jobs.updateJob(job.id, { status: status.delivered }, fixture.shopId, fixture.staffId, fixture.shopId)))
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    const item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    expect([item.quantity, item.reserved]).toEqual([3, 0])
    expect(await prisma.pointTransaction.count({ where: { jobId: job.id, type: 'EARN' } })).toBe(1)
    expect((await prisma.member.findUniqueOrThrow({ where: { id: fixture.memberId } })).pointsBalance).toBe(110)
  })

  it('releases reservations when a job is cancelled', async () => {
    const job = await jobs.createJob({ ...input(), status: status.inProgress }, fixture.shopId, fixture.staffId, fixture.shopId)
    await jobs.updateJob(job.id, { status: status.cancelled }, fixture.shopId, fixture.staffId, fixture.shopId)
    const item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    expect([item.quantity, item.reserved]).toEqual([5, 0])
    await expect(jobs.updateJob(job.id, { status: status.inProgress }, fixture.shopId, fixture.staffId, fixture.shopId)).rejects.toThrow()
  })

  it('lets a priced job on a placeholder vehicle be cancelled without a VIN', async () => {
    // Legacy rows and later vehicle edits can leave a priced job on a vehicle
    // with no VIN. Delivery still needs one, but cancelling issues nothing to
    // the customer and must not be blocked by the readiness gate.
    const placeholder = await prisma.vehicle.create({ data: {
      rootShopId: fixture.shopId, vehicleKey: `P-${randomUUID()}`, identityType: 'PLACEHOLDER',
      plateRaw: 'NOVIN', plateNorm: 'NOVIN', currentOwnerId: fixture.memberId,
    } })
    try {
      const job = await prisma.job.create({ data: {
        jobNo: `TEST-${randomUUID()}`, shopId: fixture.shopId, createdBy: fixture.staffId, date: fixture.date, time: '10:00',
        customerName: 'Customer', phone: '123', licensePlate: 'NOVIN', odometer: 100, symptoms: [], cause: 'Service',
        totalPrice: 1000, status: status.approved, memberId: fixture.memberId, vehicleId: placeholder.id,
      } })
      await expect(jobs.updateJob(job.id, { status: status.delivered }, fixture.shopId, fixture.staffId, fixture.shopId))
        .rejects.toThrow('VIN')
      const cancelled = await jobs.updateJob(job.id, { status: status.cancelled }, fixture.shopId, fixture.staffId, fixture.shopId)
      expect(cancelled.status).toBe(status.cancelled)
    } finally {
      await prisma.job.deleteMany({ where: { vehicleId: placeholder.id } })
      await prisma.vehicle.delete({ where: { id: placeholder.id } })
    }
  })

  it('moves a pre-register job with no vehicle along its lifecycle without a VIN', async () => {
    // Created straight in the table, as every job was before the vehicle
    // register existed: no member, no vehicle, a price, an open status.
    const legacy = await prisma.job.create({ data: {
      jobNo: `LEGACY-${randomUUID().slice(0, 8)}`, shopId: fixture.shopId, createdBy: fixture.staffId,
      date: fixture.date, time: '09:00', customerName: '', phone: '', licensePlate: '', odometer: 0, symptoms: [],
      cause: 'Old job', totalPrice: 222, status: status.approved,
    } })
    try {
      const inProgress = await jobs.updateJob(legacy.id, { status: status.inProgress }, fixture.shopId, fixture.staffId, fixture.shopId)
      expect(inProgress.status).toBe(status.inProgress)
      // Filling in the customer and the plate is text on the job, not a vehicle link.
      const filled = await jobs.updateJob(legacy.id, { customerName: 'Late customer', phone: '0800000000', licensePlate: 'กข 9999' }, fixture.shopId, fixture.staffId, fixture.shopId)
      expect(filled.licensePlate).toBe('กข 9999')
      expect(filled.vehicleId).toBeNull()
      // Naming a member does bring the gate back: that member has no VIN-ready vehicle on this plate.
      await expect(jobs.updateJob(legacy.id, { memberId: fixture.memberId }, fixture.shopId, fixture.staffId, fixture.shopId))
        .rejects.toThrow('VIN')
      const delivered = await jobs.updateJob(legacy.id, { status: status.delivered }, fixture.shopId, fixture.staffId, fixture.shopId)
      expect(delivered.status).toBe(status.delivered)
      expect(delivered.vehicleId).toBeNull()
    } finally {
      await prisma.crmActivity.deleteMany({ where: { jobId: legacy.id } })
      await prisma.job.delete({ where: { id: legacy.id } })
    }
  })

  it('lets a closed job take text-only corrections with the right permission', async () => {
    const job = await jobs.createJob(input(), fixture.shopId, fixture.staffId, fixture.shopId)
    await jobs.updateJob(job.id, { status: status.delivered }, fixture.shopId, fixture.staffId, fixture.shopId)
    const edit = { customerName: 'Corrected name', licensePlate: 'กข 1234' }

    await expect(jobs.updateJob(job.id, edit, fixture.shopId, fixture.staffId, fixture.shopId))
      .rejects.toThrow('ปิดแล้ว')
    const fixed = await jobs.updateJob(job.id, edit, fixture.shopId, fixture.staffId, fixture.shopId, { canEditClosed: true })
    expect(fixed.customerName).toBe('Corrected name')
    expect(fixed.licensePlate).toBe('กข 1234')
    expect(fixed.status).toBe(status.delivered)

    // The permission does not reopen anything financial or operational.
    for (const forbidden of [{ totalPrice: 5 }, { status: status.completed }, { parts: [] }, { date: '2030-01-02' }]) {
      await expect(jobs.updateJob(job.id, forbidden, fixture.shopId, fixture.staffId, fixture.shopId, { canEditClosed: true }))
        .rejects.toThrow('แก้ไม่ได้')
    }

    // Stock stays deducted and points were awarded exactly once.
    const item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    expect([item.quantity, item.reserved]).toEqual([3, 0])
    expect(await prisma.pointTransaction.count({ where: { jobId: job.id, type: 'EARN' } })).toBe(1)
  })

  it('with the full grant a closed job takes a new price, re-levels points, and reopens with a reason', async () => {
    const full = { canEditClosed: true, canEditClosedFull: true }
    const job = await jobs.createJob(input(), fixture.shopId, fixture.staffId, fixture.shopId)
    await jobs.updateJob(job.id, { status: status.delivered }, fixture.shopId, fixture.staffId, fixture.shopId)
    const balance = async () => (await prisma.member.findUniqueOrThrow({ where: { id: fixture.memberId } })).pointsBalance
    expect(await balance()).toBe(110)

    // Price up: the member gains exactly the difference, as a job-linked ADJUST.
    const repriced = await jobs.updateJob(job.id, { totalPrice: 1500 }, fixture.shopId, fixture.staffId, fixture.shopId, full)
    expect(Number(repriced.totalPrice)).toBe(1500)
    expect(repriced.status).toBe(status.delivered)
    expect(await balance()).toBe(115)
    // Price down: the difference comes back out.
    await jobs.updateJob(job.id, { totalPrice: 800 }, fixture.shopId, fixture.staffId, fixture.shopId, full)
    expect(await balance()).toBe(108)
    expect(await prisma.pointTransaction.count({ where: { jobId: job.id, type: 'EARN' } })).toBe(1)
    // Stock is untouched by a price correction.
    let item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    expect([item.quantity, item.reserved]).toEqual([3, 0])

    // Still never the parts, and a status change needs a reason and a legal target.
    await expect(jobs.updateJob(job.id, { parts: [] }, fixture.shopId, fixture.staffId, fixture.shopId, full)).rejects.toThrow('แก้ไม่ได้')
    await expect(jobs.updateJob(job.id, { status: status.completed }, fixture.shopId, fixture.staffId, fixture.shopId, full)).rejects.toThrow('เหตุผล')
    await expect(jobs.updateJob(job.id, { status: status.transferred, revertReason: 'x' }, fixture.shopId, fixture.staffId, fixture.shopId, full)).rejects.toThrow('ปลายทาง')

    // Reopen from the edit path: same effects as the revert endpoint.
    const reopened = await jobs.updateJob(job.id, { status: status.completed, revertReason: 'ลูกค้าขอแก้ราคา', totalPrice: 900 }, fixture.shopId, fixture.staffId, fixture.shopId, full)
    expect(reopened.status).toBe(status.completed)
    expect(reopened.stockStatus).toBe('reserved')
    expect(Number(reopened.totalPrice)).toBe(900)
    item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    expect([item.quantity, item.reserved]).toEqual([5, 2])
    expect(await balance()).toBe(100)
    const audit = await prisma.crmActivity.findMany({ where: { jobId: job.id, type: 'STATUS_CHANGE' }, orderBy: { createdAt: 'asc' } })
    expect(audit.map(a => (a.meta as { kind: string }).kind)).toEqual(['TRANSITION', 'PRICE_CHANGE', 'PRICE_CHANGE', 'REVERT', 'PRICE_CHANGE'])
  })

  it('reverting a delivery restores stock, takes points back, and re-delivery awards again', async () => {
    const job = await jobs.createJob(input(), fixture.shopId, fixture.staffId, fixture.shopId)
    await jobs.updateJob(job.id, { status: status.delivered }, fixture.shopId, fixture.staffId, fixture.shopId)
    expect((await prisma.member.findUniqueOrThrow({ where: { id: fixture.memberId } })).pointsBalance).toBe(110)

    await expect(jobs.revertJobStatus(job.id, { toStatus: status.completed, reason: '' }, fixture.shopId, fixture.staffId, fixture.shopId))
      .rejects.toThrow('เหตุผล')
    await expect(jobs.revertJobStatus(job.id, { toStatus: status.transferred, reason: 'x' }, fixture.shopId, fixture.staffId, fixture.shopId))
      .rejects.toThrow('ปลายทาง')

    const reverted = await jobs.revertJobStatus(job.id, { toStatus: status.completed, reason: 'กดผิดใบ' }, fixture.shopId, fixture.staffId, fixture.shopId)
    expect(reverted.status).toBe(status.completed)
    expect(reverted.stockStatus).toBe('reserved')
    let item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    expect([item.quantity, item.reserved]).toEqual([5, 2])
    expect((await prisma.member.findUniqueOrThrow({ where: { id: fixture.memberId } })).pointsBalance).toBe(100)
    // The original EARN is kept; the reversal sits beside it.
    expect(await prisma.pointTransaction.count({ where: { jobId: job.id, type: 'EARN' } })).toBe(1)
    expect(await prisma.pointTransaction.count({ where: { jobId: job.id, type: 'ADJUST' } })).toBe(1)
    // Two audit rows: the delivery itself (TRANSITION) and the revert.
    const audit = await prisma.crmActivity.findMany({ where: { jobId: job.id, type: 'STATUS_CHANGE' }, orderBy: { createdAt: 'asc' } })
    expect(audit.map(a => (a.meta as { kind: string }).kind)).toEqual(['TRANSITION', 'REVERT'])
    expect((audit[1]!.meta as { from: string; to: string })).toMatchObject({ from: status.delivered, to: status.completed })

    // Delivering again must award again, exactly once more.
    await jobs.updateJob(job.id, { status: status.delivered }, fixture.shopId, fixture.staffId, fixture.shopId)
    item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    expect([item.quantity, item.reserved]).toEqual([3, 0])
    expect((await prisma.member.findUniqueOrThrow({ where: { id: fixture.memberId } })).pointsBalance).toBe(110)
    const net = await prisma.pointTransaction.aggregate({ _sum: { points: true }, where: { jobId: job.id } })
    expect(net._sum.points).toBe(10)
    // The one-EARN-per-job index holds: the re-award is a job-linked ADJUST.
    expect(await prisma.pointTransaction.count({ where: { jobId: job.id, type: 'EARN' } })).toBe(1)
    expect(await prisma.pointTransaction.count({ where: { jobId: job.id, type: 'ADJUST' } })).toBe(2)
  })

  it('reverting a cancellation re-reserves the parts for an open state', async () => {
    const job = await jobs.createJob({ ...input(), status: status.inProgress }, fixture.shopId, fixture.staffId, fixture.shopId)
    await jobs.updateJob(job.id, { status: status.cancelled }, fixture.shopId, fixture.staffId, fixture.shopId)
    let item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    expect([item.quantity, item.reserved]).toEqual([5, 0])

    const reverted = await jobs.revertJobStatus(job.id, { toStatus: status.inProgress, reason: 'ลูกค้าเปลี่ยนใจ' }, fixture.shopId, fixture.staffId, fixture.shopId)
    expect(reverted.status).toBe(status.inProgress)
    item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    expect([item.quantity, item.reserved]).toEqual([5, 2])

    // An open job cannot be "reverted": that is what PATCH is for.
    await expect(jobs.revertJobStatus(job.id, { toStatus: status.approved, reason: 'x' }, fixture.shopId, fixture.staffId, fixture.shopId))
      .rejects.toThrow('เฉพาะใบงานที่ส่งมอบหรือยกเลิก')
  })

  it('cancelling with consumed parts deducts stock, and a revert brings it back', async () => {
    const job = await jobs.createJob({ ...input(), status: status.inProgress }, fixture.shopId, fixture.staffId, fixture.shopId)
    let item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    expect([item.quantity, item.reserved]).toEqual([5, 2])

    const cancelled = await jobs.updateJob(job.id, { status: status.cancelled, partsConsumed: true }, fixture.shopId, fixture.staffId, fixture.shopId)
    expect(cancelled.stockStatus).toBe('deducted')
    item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    expect([item.quantity, item.reserved]).toEqual([3, 0])
    expect(await prisma.stockAdjustLog.count({ where: { stockItemId: fixture.itemId, reason: `cancel:${job.id}` } })).toBe(1)

    const reverted = await jobs.revertJobStatus(job.id, { toStatus: status.inProgress, reason: 'ถอดอะไหล่คืนแล้ว' }, fixture.shopId, fixture.staffId, fixture.shopId)
    expect(reverted.stockStatus).toBe('reserved')
    item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    expect([item.quantity, item.reserved]).toEqual([5, 2])
  })

  it('cancelling an approved job with consumed parts reserves and deducts in one step', async () => {
    const job = await jobs.createJob(input(), fixture.shopId, fixture.staffId, fixture.shopId) // approved: nothing reserved yet
    await jobs.updateJob(job.id, { status: status.cancelled, partsConsumed: true }, fixture.shopId, fixture.staffId, fixture.shopId)
    const item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    expect([item.quantity, item.reserved]).toEqual([3, 0])
  })

  it('cancelling without consumed parts still releases the reservation', async () => {
    const job = await jobs.createJob({ ...input(), status: status.inProgress }, fixture.shopId, fixture.staffId, fixture.shopId)
    const cancelled = await jobs.updateJob(job.id, { status: status.cancelled, partsConsumed: false }, fixture.shopId, fixture.staffId, fixture.shopId)
    expect(cancelled.stockStatus).toBe('none')
    const item = await prisma.stockItem.findUniqueOrThrow({ where: { id: fixture.itemId } })
    expect([item.quantity, item.reserved]).toEqual([5, 0])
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
