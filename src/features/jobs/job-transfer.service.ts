import { getRootShopId } from '@/lib/shopHierarchy'
import { BusinessError, runTransaction } from '@/features/shared/transactions'
import { applyJobStock } from '@/features/stock/job-stock.service'
import { JOB_STATUS } from './job-status'

export function resolveJobTransfer(jobId: string, action: 'accept' | 'reject' | 'cancel', userId: string) {
  return runTransaction(async tx => {
    const transfer = await tx.jobTransfer.findUnique({ where: { jobId }, include: { job: { include: { jobParts: true } } } })
    if (!transfer || transfer.status !== 'PENDING') throw new BusinessError('รายการโอนงานถูกดำเนินการไปแล้ว')
    if (action === 'accept') {
      if (transfer.job.status === JOB_STATUS.delivered || transfer.job.status === JOB_STATUS.cancelled || transfer.job.stockStatus === 'deducted') throw new BusinessError('ใบงานตัดสต็อกแล้ว')
      if (transfer.job.stockStatus === 'reserved') {
        await applyJobStock(tx, 'release', transfer.job.jobParts.filter(p => p.quantity > 0), transfer.fromShopId, jobId, userId)
      }
      await tx.job.update({ where: { id: jobId }, data: { status: JOB_STATUS.transferred, stockStatus: 'none' } })
    }
    await tx.jobTransfer.update({ where: { id: transfer.id }, data: {
      status: action === 'accept' ? 'ACCEPTED' : action === 'reject' ? 'REJECTED' : 'CANCELLED',
    } })
  })
}

export function createJobTransfer(jobId: string, shopId: string, toShopId: string, userId: string, note?: string) {
  if (!toShopId || toShopId === shopId) throw new BusinessError('กรุณาเลือกร้านปลายทาง')
  return runTransaction(async tx => {
    const job = await tx.job.findFirst({ where: { id: jobId, shopId }, include: { transfer: true } })
    if (!job) throw new BusinessError('ไม่พบใบงาน', 404)
    if (job.status === JOB_STATUS.delivered || job.status === JOB_STATUS.cancelled || job.stockStatus === 'deducted') {
      throw new BusinessError('ไม่สามารถโอนใบงานที่สิ้นสุดแล้ว')
    }
    if (job.transfer && ['PENDING', 'ACCEPTED'].includes(job.transfer.status)) throw new BusinessError('ใบงานนี้มีการโอนอยู่แล้ว')
    const destination = await tx.shop.findUnique({ where: { id: toShopId }, select: { id: true } })
    if (!destination) throw new BusinessError('ไม่พบร้านปลายทาง', 404)
    const [root, destinationRoot] = await Promise.all([getRootShopId(shopId, tx), getRootShopId(toShopId, tx)])
    if (root !== destinationRoot) {
      const partner = await tx.shopPartner.findFirst({ where: { status: 'ACCEPTED', OR: [
        { shopId, partnerId: toShopId }, { shopId: toShopId, partnerId: shopId },
      ] } })
      if (!partner) throw new BusinessError('ร้านปลายทางต้องเป็นสาขาหรือพันธมิตร')
    }
    if (job.transfer) {
      await tx.jobTransfer.update({ where: { id: job.transfer.id }, data: { fromShopId: shopId, toShopId, status: 'PENDING', previousJobStatus: job.status, requestedBy: userId, note: note || null } })
      return tx.jobTransfer.findUniqueOrThrow({ where: { id: job.transfer.id }, include: { toShop: { select: { name: true, refCode: true } } } })
    }
    return tx.jobTransfer.create({ data: { jobId, fromShopId: shopId, toShopId, previousJobStatus: job.status,
      requestedBy: userId, note: note || null }, include: { toShop: { select: { name: true, refCode: true } } } })
  })
}
