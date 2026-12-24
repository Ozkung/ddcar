import { listDuplicateCandidates, mergeMembers } from '@/features/crm/merge.service'
import { prisma } from '@/lib/prisma'

jest.mock('@/lib/prisma', () => ({
  prisma: {
    member: { findMany: jest.fn() },
    $transaction: jest.fn(),
  },
}))

jest.mock('@/features/shared/transactions', () => {
  const actual = jest.requireActual('@/features/shared/transactions')
  return {
    ...actual,
    runTransaction: (operation: (tx: unknown) => Promise<unknown>) => operation((globalThis as any).__crmTx),
  }
})

const baseMember = {
  id: 't1', name: 'ปลายทาง', phone: '0812345678', email: null, lineUserId: null,
  phoneNorm: '0812345678', emailNorm: null, status: 'ACTIVE', createdAt: new Date('2026-01-01'),
  pointsBalance: 100, firstName: null, lastName: null, birthDate: null, address: null,
  pdpaConsentAt: null, marketingConsentAt: null, mergedIntoId: null,
}

describe('listDuplicateCandidates', () => {
  it('groups active members by phone, line, and email', async () => {
    (prisma.member.findMany as jest.Mock).mockResolvedValue([
      baseMember,
      { ...baseMember, id: 's1', name: 'ต้นทาง', lineUserId: 'U1', emailNorm: 'a@b.com' },
      { ...baseMember, id: 's2', name: 'คนอื่น', lineUserId: 'U1', emailNorm: 'a@b.com' },
      { ...baseMember, id: 's3', name: 'คนเดียว', phoneNorm: '0999999999' },
    ])
    const result = await listDuplicateCandidates('root1')
    expect(prisma.member.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { rootShopId: 'root1', deletedAt: null, mergedIntoId: null },
    }))
    expect(result.map(g => [g.reason, g.value])).toEqual([
      ['PHONE_NORM', '0812345678'],
      ['LINE_USER_ID', 'U1'],
      ['EMAIL_NORM', 'a@b.com'],
    ])
    expect(result.every(g => g.members.length > 1)).toBe(true)
  })
})

describe('mergeMembers', () => {
  it('rejects self merge', async () => {
    await expect(mergeMembers({ rootShopId: 'root1', targetId: 't1', sourceId: 't1', actorId: 'u1' }))
      .rejects.toThrow('ไม่สามารถรวมสมาชิกคนเดียวกันได้')
  })

  it('moves related records, sums points, and soft deletes source', async () => {
    const tx = {
      member: {
        findFirst: jest.fn(async ({ where: { id } }: any) =>
          id === 't1' ? baseMember : { ...baseMember, id: 's1', name: 'ต้นทาง', pointsBalance: 50 }),
        update: jest.fn(async () => ({})),
      },
      job: { updateMany: jest.fn(async () => ({ count: 2 })) },
      pointTransaction: { updateMany: jest.fn(async () => ({ count: 1 })) },
      rewardRedemption: { updateMany: jest.fn(async () => ({ count: 1 })) },
      liffRegistration: { updateMany: jest.fn(async () => ({ count: 1 })) },
      lead: { updateMany: jest.fn(async () => ({ count: 1 })) },
      deal: { updateMany: jest.fn(async () => ({ count: 1 })) },
      quotation: { updateMany: jest.fn(async () => ({ count: 1 })) },
      crmActivity: { updateMany: jest.fn(async () => ({ count: 1 })), create: jest.fn(async () => ({})) },
      memberVehicle: { findMany: jest.fn(async () => []), update: jest.fn(async () => ({})), updateMany: jest.fn(async () => ({})) },
      vehicle: { findUnique: jest.fn(async () => null), update: jest.fn(async () => ({})) },
    }
    ;(globalThis as any).__crmTx = tx

    const result = await mergeMembers({ rootShopId: 'root1', targetId: 't1', sourceId: 's1', actorId: 'u1' })
    expect(result).toEqual({ targetId: 't1', sourceId: 's1' })
    expect(tx.job.updateMany).toHaveBeenCalledWith({ where: { memberId: 's1' }, data: { memberId: 't1' } })
    expect(tx.member.update).toHaveBeenNthCalledWith(1, {
      where: { id: 't1' },
      data: expect.objectContaining({ pointsBalance: 150 }),
    })
    expect(tx.member.update).toHaveBeenNthCalledWith(2, {
      where: { id: 's1' },
      data: expect.objectContaining({ mergedIntoId: 't1', isActive: false, status: 'INACTIVE', deletedBy: 'u1' }),
    })
    expect(tx.crmActivity.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ type: 'SYSTEM', meta: { mergedSourceId: 's1', mergedTargetId: 't1' } }),
    }))
  })
})
