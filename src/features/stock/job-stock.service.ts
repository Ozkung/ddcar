import { BusinessError, type Transaction } from '@/features/shared/transactions'

export type Part = { stockItemId: string; quantity: number }

export function validateParts(parts: unknown): Part[] {
  if (!Array.isArray(parts)) throw new BusinessError('รายการอะไหล่ไม่ถูกต้อง')
  const seen = new Set<string>()
  return parts.map((part: Part) => {
    if (!part || typeof part.stockItemId !== 'string' || !part.stockItemId ||
      !Number.isFinite(part.quantity) || part.quantity <= 0 || seen.has(part.stockItemId)) {
      throw new BusinessError('รายการอะไหล่หรือจำนวนไม่ถูกต้อง')
    }
    seen.add(part.stockItemId)
    return { stockItemId: part.stockItemId, quantity: part.quantity }
  })
}

export type StockAction = 'reserve' | 'deduct' | 'release' | 'restore'

export async function applyJobStock(
  tx: Transaction, action: StockAction,
  parts: Part[], shopId: string, jobId: string, userId: string, reasonPrefix = 'job',
) {
  for (const part of [...parts].sort((a, b) => a.stockItemId.localeCompare(b.stockItemId))) {
    const item = await tx.stockItem.findFirst({ where: { id: part.stockItemId, shopId } })
    if (!item) throw new BusinessError('ไม่พบอะไหล่นี้ในร้าน', 404)
    if (action === 'restore') {
      // Undo a deduction: the quantity returns and the reservation is reinstated,
      // leaving the item exactly as it was before delivery. Logged, since the
      // on-hand figure really does change.
      await tx.stockItem.update({
        where: { id: item.id },
        data: { quantity: { increment: part.quantity }, reserved: { increment: part.quantity } },
      })
      await tx.stockAdjustLog.create({ data: { stockItemId: item.id, delta: part.quantity, reason: `${reasonPrefix}:${jobId}`, userId } })
      continue
    }
    if (action === 'reserve') {
      if (item.quantity - item.reserved < part.quantity) throw new BusinessError(`อะไหล่ "${item.name}" มีไม่เพียงพอ`)
      await tx.stockItem.update({ where: { id: item.id }, data: { reserved: { increment: part.quantity } } })
    } else {
      if (item.reserved < part.quantity || (action === 'deduct' && item.quantity < part.quantity)) {
        throw new BusinessError(`ยอดอะไหล่ "${item.name}" ไม่สอดคล้องกับยอดจอง`)
      }
      await tx.stockItem.update({
        where: { id: item.id },
        data: { reserved: { decrement: part.quantity }, ...(action === 'deduct' ? { quantity: { decrement: part.quantity } } : {}) },
      })
      if (action === 'deduct') {
        await tx.stockAdjustLog.create({ data: { stockItemId: item.id, delta: -part.quantity, reason: `${reasonPrefix}:${jobId}`, userId } })
      }
    }
  }
}
