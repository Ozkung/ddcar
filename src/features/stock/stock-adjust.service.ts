import { BusinessError, runTransaction } from '@/features/shared/transactions'

export function adjustStock(input: { id: string; shopId: string; delta: number; reason: string; userId: string }) {
  if (!Number.isFinite(input.delta) || input.delta === 0 || !['รับของ', 'ตัดของหาย', 'ปรับปรุงยอด'].includes(input.reason)) {
    throw new BusinessError('จำนวนหรือเหตุผลไม่ถูกต้อง')
  }
  return runTransaction(async tx => {
    const item = await tx.stockItem.findFirst({ where: { id: input.id, shopId: input.shopId } })
    if (!item) throw new BusinessError('ไม่พบข้อมูล', 404)
    if (item.quantity + input.delta < item.reserved) throw new BusinessError('ยอดคงเหลือต้องไม่น้อยกว่ายอดจอง')
    const updated = await tx.stockItem.update({ where: { id: item.id }, data: { quantity: { increment: input.delta } } })
    await tx.stockAdjustLog.create({ data: { stockItemId: item.id, delta: input.delta, reason: input.reason, userId: input.userId } })
    return updated
  })
}
