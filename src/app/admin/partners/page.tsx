import { prisma } from '@/lib/prisma'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'
import PartnersTable from './PartnersTable'

export default async function PartnersPage() {
  const access = await requirePagePermission(PERMISSIONS.PARTNERS_MANAGE, '/')
  const { isSuperAdmin, shopId, roleCode } = access

  const myShop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { refCode: true, name: true },
  })

  if (isSuperAdmin) {
    const [allRecords, shops] = await Promise.all([
      prisma.shopPartner.findMany({
        include: {
          shop:    { select: { id: true, name: true, refCode: true } },
          partner: { select: { id: true, name: true, refCode: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.shop.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ])

    const accepted = allRecords.filter(r => r.status === 'ACCEPTED' && r.shopId < r.partnerId)
    const pending  = allRecords.filter(r => r.status === 'PENDING')

    return (
      <PartnersTable
        role="SUPER_ADMIN"
        myRefCode={myShop?.refCode ?? ''}
        accepted={accepted}
        pending={pending}
        shops={shops}
      />
    )
  }

  const [acceptedRaw, incomingRaw, outgoingRaw] = await Promise.all([
    prisma.shopPartner.findMany({
      where: { shopId, status: 'ACCEPTED' },
      include: { partner: { select: { id: true, name: true, refCode: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.shopPartner.findMany({
      where: { partnerId: shopId, status: 'PENDING' },
      include: { shop: { select: { id: true, name: true, refCode: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.shopPartner.findMany({
      where: { shopId, status: 'PENDING' },
      include: { partner: { select: { id: true, name: true, refCode: true } } },
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return (
    <PartnersTable
      role={roleCode}
      myRefCode={myShop?.refCode ?? ''}
      accepted={acceptedRaw}
      incoming={incomingRaw}
      outgoing={outgoingRaw}
    />
  )
}
