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

/** Points this job has handed out and not taken back. */
async function netJobPoints(tx: Transaction, jobId: string): Promise<number> {
  const sum = await tx.pointTransaction.aggregate({
    _sum: { points: true },
    where: { jobId, type: { in: ['EARN', 'ADJUST'] } },
  })
  return sum._sum.points ?? 0
}

/**
 * Brings the points a job has handed out into line with what it should hold:
 * what the total earns at the member's current tier when the job is delivered,
 * nothing otherwise. One job-linked transaction carries the difference. The
 * first award is the EARN (the database allows one per job); every later move,
 * up or down, is an ADJUST, so the ledger reads as a history and never loses
 * the original line. Taking points back fails if the member has spent them.
 */
export async function syncJobPoints(tx: Transaction, input: {
  jobId: string; memberId: string; delivered: boolean; totalPrice: number; userId: string; note: string
}) {
  const member = await tx.member.findFirst({ where: { id: input.memberId, deletedAt: null } })
  if (!member) return
  const target = input.delivered ? pointsForJob(input.totalPrice, member.tier) : 0
  const delta = target - await netJobPoints(tx, input.jobId)
  if (delta === 0) return
  const earned = await tx.pointTransaction.findFirst({ where: { jobId: input.jobId, type: 'EARN' }, select: { id: true } })
  const details = delta > 0 && !earned
    ? { type: 'EARN' as const, jobId: input.jobId }
    : { type: 'ADJUST' as const, jobId: input.jobId, createdBy: input.userId, note: input.note }
  try {
    await changeBalance(tx, member.id, delta, details)
  } catch (error) {
    if (error instanceof BusinessError && delta < 0) {
      throw new BusinessError(`สมาชิกใช้แต้มจากใบงานนี้ไปแล้ว (ต้องถอน ${-delta} แต้ม) จึงเปลี่ยนไม่ได้`, 422)
    }
    throw error
  }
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

