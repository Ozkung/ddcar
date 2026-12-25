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

export async function earnJobPoints(tx: Transaction, job: { id: string; memberId: string | null; totalPrice: number }) {
  if (!job.memberId) return
  // Net rather than "any EARN exists": a reverted delivery leaves an EARN and a
  // matching negative ADJUST behind, and re-delivering must award again.
  if (await netJobPoints(tx, job.id) > 0) return
  const member = await tx.member.findFirst({ where: { id: job.memberId, deletedAt: null } })
  if (!member) return
  const points = pointsForJob(job.totalPrice, member.tier)
  if (points <= 0) return
  // The database holds a partial unique index, one EARN per job (written by hand
  // in migration 20261219000000; Prisma's schema cannot express it, so it is not
  // declared there). A job delivered again after a revert therefore records its
  // re-award as a job-linked ADJUST, keeping that invariant and a readable ledger:
  // EARN +n, ADJUST -n (revert), ADJUST +n (re-delivery).
  const alreadyEarned = await tx.pointTransaction.findFirst({ where: { jobId: job.id, type: 'EARN' }, select: { id: true } })
  await changeBalance(tx, member.id, points, alreadyEarned
    ? { type: 'ADJUST', jobId: job.id, note: 'ส่งมอบซ้ำหลังย้อนสถานะ' }
    : { type: 'EARN', jobId: job.id })
}

/**
 * Takes back whatever this job awarded, as a negative ADJUST that keeps the
 * original EARN in the ledger. Fails if the member has since spent the points.
 */
export async function reverseJobPoints(tx: Transaction, input: { jobId: string; memberId: string; userId: string; reason: string }) {
  const net = await netJobPoints(tx, input.jobId)
  if (net <= 0) return
  try {
    await changeBalance(tx, input.memberId, -net, {
      type: 'ADJUST', jobId: input.jobId, createdBy: input.userId,
      note: `ย้อนสถานะใบงาน: ${input.reason}`,
    })
  } catch (error) {
    if (error instanceof BusinessError) {
      throw new BusinessError(`สมาชิกใช้แต้มจากใบงานนี้ไปแล้ว (${net} แต้ม) จึงย้อนสถานะไม่ได้`, 422)
    }
    throw error
  }
}

/**
 * A delivered job's price was corrected: bring the member's points to what the
 * new total earns, as one job-linked ADJUST for the difference. The member's
 * current tier is used, the same one a re-delivery would use.
 */
export async function relevelJobPoints(tx: Transaction, input: { jobId: string; memberId: string; totalPrice: number; userId: string; note: string }) {
  const member = await tx.member.findFirst({ where: { id: input.memberId, deletedAt: null } })
  if (!member) return
  const delta = pointsForJob(input.totalPrice, member.tier) - await netJobPoints(tx, input.jobId)
  if (delta === 0) return
  try {
    await changeBalance(tx, member.id, delta, { type: 'ADJUST', jobId: input.jobId, createdBy: input.userId, note: input.note })
  } catch (error) {
    if (error instanceof BusinessError) {
      throw new BusinessError(`สมาชิกใช้แต้มจากใบงานนี้ไปแล้ว จึงลดราคาไม่ได้ (ต้องถอน ${-delta} แต้ม)`, 422)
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

