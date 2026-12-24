import { BusinessError, runTransaction, type Transaction } from '@/features/shared/transactions'
import { tierForBalance, pointsForJob } from '@/lib/membership'

const memberSelection = { id: true, pointsBalance: true, tier: true } as const

async function changeBalance(
  tx: Transaction, memberId: string, delta: number,
  details: { type: 'EARN' | 'REDEEM' | 'TRANSFER_IN' | 'TRANSFER_OUT' | 'ADJUST'; jobId?: string; relatedMemberId?: string; rewardRedemptionId?: string; note?: string | null; createdBy?: string },
) {
  const member = await tx.member.findFirst({ where: { id: memberId, deletedAt: null } })
  if (!member) throw new BusinessError('ไม่พบสมาชิก', 404)
  const balance = member.pointsBalance + delta
  if (!Number.isSafeInteger(delta) || balance < 0 || balance > 2147483647) {
    throw new BusinessError('ยอดแต้มไม่ถูกต้องหรือไม่เพียงพอ')
  }
  await tx.pointTransaction.create({ data: { memberId, points: delta, balanceAfter: balance, ...details } })
  return tx.member.update({ where: { id: memberId }, data: { pointsBalance: balance, tier: tierForBalance(balance) }, select: memberSelection })
}

async function findMember(tx: Transaction, id: string, rootShopId: string) {
  const member = await tx.member.findFirst({ where: { id, rootShopId, isActive: true, deletedAt: null } })
  if (!member) throw new BusinessError('ไม่พบสมาชิก', 404)
  return member
}

export async function earnJobPoints(tx: Transaction, job: { id: string; memberId: string | null; totalPrice: number }) {
  if (!job.memberId) return
  const existing = await tx.pointTransaction.findFirst({ where: { jobId: job.id, type: 'EARN' } })
  if (existing) return
  const member = await tx.member.findFirst({ where: { id: job.memberId, deletedAt: null } })
  if (!member) return
  const points = pointsForJob(job.totalPrice, member.tier)
  if (points > 0) await changeBalance(tx, member.id, points, { type: 'EARN', jobId: job.id })
}

export function adjustPoints(input: { id: string; rootShopId: string; delta: number; note?: string | null; userId: string }) {
  if (!Number.isSafeInteger(input.delta) || input.delta === 0) throw new BusinessError('กรุณาระบุจำนวนแต้มเป็นจำนวนเต็มที่ไม่เป็นศูนย์')
  return runTransaction(async tx => {
    await findMember(tx, input.id, input.rootShopId)
    return changeBalance(tx, input.id, input.delta, { type: 'ADJUST', note: input.note, createdBy: input.userId })
  })
}

export function transferPoints(input: { fromId: string; toId: string; rootShopId: string; amount: number; userId: string }) {
  if (!input.fromId || !input.toId || input.fromId === input.toId || !Number.isSafeInteger(input.amount) || input.amount <= 0) {
    throw new BusinessError('กรุณาระบุสมาชิกและจำนวนแต้มให้ถูกต้อง')
  }
  return runTransaction(async tx => {
    await findMember(tx, input.fromId, input.rootShopId)
    await findMember(tx, input.toId, input.rootShopId)
    const from = await changeBalance(tx, input.fromId, -input.amount, { type: 'TRANSFER_OUT', relatedMemberId: input.toId, createdBy: input.userId })
    const to = await changeBalance(tx, input.toId, input.amount, { type: 'TRANSFER_IN', relatedMemberId: input.fromId, createdBy: input.userId })
    return { from, to }
  })
}

export function redeemReward(input: { memberId: string; rewardId: string; rootShopId: string; userId: string }) {
  return runTransaction(async tx => {
    await findMember(tx, input.memberId, input.rootShopId)
    const reward = await tx.reward.findFirst({ where: { id: input.rewardId, rootShopId: input.rootShopId, isActive: true } })
    if (!reward) throw new BusinessError('ไม่พบของรางวัลนี้', 404)
    if (reward.pointsCost <= 0 || (reward.stock !== null && reward.stock <= 0)) throw new BusinessError('ของรางวัลไม่พร้อมใช้งาน')
    const redemption = await tx.rewardRedemption.create({ data: {
      memberId: input.memberId, rewardId: reward.id, pointsCost: reward.pointsCost, redeemedBy: input.userId,
    } })
    if (reward.stock !== null) await tx.reward.update({ where: { id: reward.id }, data: { stock: { decrement: 1 } } })
    return changeBalance(tx, input.memberId, -reward.pointsCost, { type: 'REDEEM', rewardRedemptionId: redemption.id, createdBy: input.userId })
  })
}

