import { prisma } from '@/lib/prisma'
import { BusinessError, runTransaction } from '@/features/shared/transactions'

export type DuplicateCandidate = {
  reason: 'PHONE_NORM' | 'LINE_USER_ID' | 'EMAIL_NORM'
  value: string
  members: { id: string; name: string; phone: string; email: string | null; lineUserId: string | null; status: string; createdAt: Date }[]
}

export async function listDuplicateCandidates(rootShopId: string) {
  const members = await prisma.member.findMany({
    where: { rootShopId, deletedAt: null, mergedIntoId: null },
    select: { id: true, name: true, phone: true, email: true, lineUserId: true, phoneNorm: true, emailNorm: true, status: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: 1000,
  })

  const groups = new Map<string, DuplicateCandidate>()
  const add = (reason: DuplicateCandidate['reason'], value: string | null | undefined, member: (typeof members)[number]) => {
    if (!value) return
    const key = `${reason}:${value}`
    const existing = groups.get(key)
    const payload = { id: member.id, name: member.name, phone: member.phone, email: member.email, lineUserId: member.lineUserId, status: member.status, createdAt: member.createdAt }
    if (existing) {
      if (!existing.members.some(m => m.id === member.id)) existing.members.push(payload)
    } else {
      groups.set(key, { reason, value, members: [payload] })
    }
  }

  for (const member of members) {
    add('PHONE_NORM', member.phoneNorm, member)
    add('LINE_USER_ID', member.lineUserId, member)
    add('EMAIL_NORM', member.emailNorm, member)
  }

  return [...groups.values()].filter(group => group.members.length > 1).slice(0, 100)
}

export async function mergeMembers(input: { rootShopId: string; targetId: string; sourceId: string; actorId: string }) {
  if (input.targetId === input.sourceId) throw new BusinessError('ไม่สามารถรวมสมาชิกคนเดียวกันได้')

  return runTransaction(async tx => {
    const [target, source] = await Promise.all([
      tx.member.findFirst({ where: { id: input.targetId, rootShopId: input.rootShopId, deletedAt: null } }),
      tx.member.findFirst({ where: { id: input.sourceId, rootShopId: input.rootShopId, deletedAt: null } }),
    ])
    if (!target || !source) throw new BusinessError('ไม่พบสมาชิกที่ต้องการรวม', 404)
    if (source.mergedIntoId) throw new BusinessError('สมาชิกต้นทางถูกรวมไปแล้ว')
    if (target.mergedIntoId) throw new BusinessError('สมาชิกปลายทางถูกรวมไปแล้ว')

    await tx.job.updateMany({ where: { memberId: source.id }, data: { memberId: target.id } })
    await tx.pointTransaction.updateMany({ where: { memberId: source.id }, data: { memberId: target.id } })
    await tx.rewardRedemption.updateMany({ where: { memberId: source.id }, data: { memberId: target.id } })
    await tx.liffRegistration.updateMany({ where: { memberId: source.id }, data: { memberId: target.id } })
    await tx.lead.updateMany({ where: { memberId: source.id }, data: { memberId: target.id } })
    await tx.deal.updateMany({ where: { memberId: source.id }, data: { memberId: target.id } })
    await tx.quotation.updateMany({ where: { memberId: source.id }, data: { memberId: target.id } })
    await tx.crmActivity.updateMany({ where: { memberId: source.id }, data: { memberId: target.id } })

    const sourceVehicles = await tx.memberVehicle.findMany({ where: { memberId: source.id, deletedAt: null }, select: { id: true, vehicleId: true, isCurrent: true } })
    for (const ownership of sourceVehicles) {
      const targetOwns = await tx.memberVehicle.findFirst({ where: { memberId: target.id, vehicleId: ownership.vehicleId, deletedAt: null }, select: { id: true } })
      if (targetOwns) {
        await tx.memberVehicle.update({ where: { id: ownership.id }, data: { isCurrent: false, toAt: new Date(), deletedAt: new Date(), deletedBy: input.actorId } })
      } else {
        await tx.memberVehicle.update({ where: { id: ownership.id }, data: { memberId: target.id } })
      }
      if (ownership.isCurrent) {
        const vehicle = await tx.vehicle.findUnique({ where: { id: ownership.vehicleId }, select: { id: true, currentOwnerId: true } })
        if (vehicle?.currentOwnerId === source.id) {
          await tx.vehicle.update({ where: { id: vehicle.id }, data: { currentOwnerId: target.id } })
          await tx.memberVehicle.updateMany({ where: { vehicleId: vehicle.id, memberId: target.id, deletedAt: null }, data: { isCurrent: true } })
        }
      }
    }

    const balance = target.pointsBalance + source.pointsBalance
    if (balance > 2147483647) throw new BusinessError('ยอดแต้มรวมเกินขีดจำกัด')
    await tx.member.update({
      where: { id: target.id },
      data: {
        name: target.name || source.name,
        phone: target.phone || source.phone,
        phoneNorm: target.phoneNorm ?? source.phoneNorm,
        email: target.email ?? source.email,
        emailNorm: target.emailNorm ?? source.emailNorm,
        lineUserId: target.lineUserId ?? source.lineUserId,
        firstName: target.firstName ?? source.firstName,
        lastName: target.lastName ?? source.lastName,
        birthDate: target.birthDate ?? source.birthDate,
        address: target.address ?? source.address,
        pdpaConsentAt: target.pdpaConsentAt ?? source.pdpaConsentAt,
        marketingConsentAt: target.marketingConsentAt ?? source.marketingConsentAt,
        pointsBalance: balance,
      },
    })
    await tx.member.update({
      where: { id: source.id },
      data: { mergedIntoId: target.id, isActive: false, status: 'INACTIVE', deletedAt: new Date(), deletedBy: input.actorId },
    })
    await tx.crmActivity.create({
      data: {
        rootShopId: input.rootShopId,
        memberId: target.id,
        type: 'SYSTEM',
        body: `รวมสมาชิก ${source.name} (${source.phone}) เข้ากับ ${target.name}`,
        createdBy: input.actorId,
        meta: { mergedSourceId: source.id, mergedTargetId: target.id },
      },
    })
    return { targetId: target.id, sourceId: source.id }
  })
}
