import { getRootShopId } from '@/lib/shopHierarchy'
import { Prisma } from '@prisma/client'
import { BusinessError, runTransaction } from '@/features/shared/transactions'
import { applyJobStock, validateParts, type Part } from './job-stock.service'

export function createStockTransfer(input: {
  fromShopId: string; toShopId: string; deliveryDate: Date; type: 'BRANCH' | 'PARTNER_SALE'
  note?: string | null; unitPrice?: number | null; userId: string; items: Part[]
}) {
  const items = validateParts(input.items)
  if (!items.length) throw new BusinessError('กรุณาเลือกอะไหล่')
  if (!input.toShopId || input.fromShopId === input.toShopId || !Number.isFinite(input.deliveryDate.getTime()) ||
    !['BRANCH', 'PARTNER_SALE'].includes(input.type)) throw new BusinessError('ข้อมูลการโอนไม่ถูกต้อง')
  if (input.type === 'PARTNER_SALE' && (input.unitPrice == null || !Number.isFinite(input.unitPrice) ||
    input.unitPrice <= 0 || input.unitPrice > 999999999999.99 || new Prisma.Decimal(input.unitPrice).decimalPlaces() > 2)) {
    throw new BusinessError('ราคาต่อหน่วยไม่ถูกต้อง')
  }
  return runTransaction(async tx => {
    const destination = await tx.shop.findUnique({ where: { id: input.toShopId }, select: { id: true } })
    if (!destination) throw new BusinessError('ไม่พบร้านปลายทาง', 404)
    if (input.type === 'BRANCH') {
      const [sourceRoot, destinationRoot] = await Promise.all([
        getRootShopId(input.fromShopId, tx), getRootShopId(input.toShopId, tx),
      ])
      if (sourceRoot !== destinationRoot) throw new BusinessError('ร้านปลายทางต้องอยู่ในกลุ่มสาขาเดียวกัน')
    } else {
      const partner = await tx.shopPartner.findFirst({ where: { shopId: input.fromShopId, partnerId: input.toShopId, status: 'ACCEPTED' } })
      if (!partner) throw new BusinessError('ร้านนี้ไม่ใช่พันธมิตรของท่าน')
    }
    const count = await tx.stockItem.count({ where: { shopId: input.fromShopId, id: { in: items.map(i => i.stockItemId) } } })
    if (count !== items.length) throw new BusinessError('ไม่พบอะไหล่บางรายการในร้าน')
    const transfer = await tx.stockTransfer.create({ data: {
      fromShopId: input.fromShopId, toShopId: input.toShopId, type: input.type,
      status: input.type === 'BRANCH' ? 'IN_TRANSIT' : 'PENDING',
      deliveryDate: input.deliveryDate, note: input.note || null, requestedBy: input.userId,
      unitPrice: input.unitPrice ?? null, items: { create: items },
    }, include: { items: true } })
    if (input.type === 'BRANCH') await applyJobStock(tx, 'reserve', items, input.fromShopId, transfer.id, input.userId)
    return transfer
  })
}

export function approveStockTransfer(id: string, userId: string) {
  return runTransaction(async tx => {
    const transfer = await tx.stockTransfer.findUnique({ where: { id }, include: { items: true } })
    if (!transfer || transfer.type !== 'PARTNER_SALE' || transfer.status !== 'PENDING') throw new BusinessError('ไม่สามารถอนุมัติรายการนี้ได้')
    await applyJobStock(tx, 'reserve', transfer.items, transfer.fromShopId, id, userId, 'transfer')
    await tx.stockTransfer.update({ where: { id }, data: { status: 'IN_TRANSIT' } })
  })
}

export function finishStockTransfer(id: string, action: 'DELIVERED' | 'CANCELLED', userId: string) {
  return runTransaction(async tx => {
    const transfer = await tx.stockTransfer.findUnique({ where: { id }, include: { items: { include: { stockItem: true } } } })
    if (!transfer) throw new BusinessError('ไม่พบข้อมูล', 404)
    if (action === 'DELIVERED' && !['IN_TRANSIT', 'DISPUTED'].includes(transfer.status)) throw new BusinessError('ไม่สามารถยืนยันรับรายการนี้ได้')
    if (action === 'CANCELLED' && !['PENDING', 'IN_TRANSIT', 'DISPUTED'].includes(transfer.status)) throw new BusinessError('ไม่สามารถยกเลิกรายการนี้ได้')
    if (transfer.status !== 'PENDING') {
      await applyJobStock(tx, action === 'DELIVERED' ? 'deduct' : 'release', transfer.items, transfer.fromShopId, id, userId, 'transfer')
    }
    if (action === 'DELIVERED') {
      for (const item of transfer.items) {
        const source = item.stockItem
        const existing = await tx.stockItem.findFirst({ where: { shopId: transfer.toShopId, name: source.name } })
        const destination = existing
          ? await tx.stockItem.update({ where: { id: existing.id }, data: { quantity: { increment: item.quantity } } })
          : await tx.stockItem.create({ data: { shopId: transfer.toShopId, name: source.name, category: source.category,
              unit: source.unit, quantity: item.quantity, costPrice: source.costPrice } })
        await tx.stockAdjustLog.create({ data: { stockItemId: destination.id, delta: item.quantity, reason: `transfer:${id}`, userId } })
      }
    }
    await tx.stockTransfer.update({ where: { id }, data: { status: action, ...(action === 'DELIVERED' ? { receivedAt: new Date() } : {}) } })
  })
}

export function rejectStockTransfer(id: string) {
  return runTransaction(async tx => {
    const result = await tx.stockTransfer.updateMany({ where: { id, type: 'PARTNER_SALE', status: 'PENDING' }, data: { status: 'REJECTED' } })
    if (result.count !== 1) throw new BusinessError('ไม่สามารถปฏิเสธรายการนี้ได้')
  })
}

export function disputeStockTransfer(id: string, message: string, userId: string) {
  return runTransaction(async tx => {
    const result = await tx.stockTransfer.updateMany({ where: { id, status: 'IN_TRANSIT' }, data: { status: 'DISPUTED' } })
    if (result.count !== 1) throw new BusinessError('ไม่สามารถร้องขอในสถานะนี้ได้')
    await tx.transferDispute.create({ data: { transferId: id, raisedBy: userId, message } })
  })
}
