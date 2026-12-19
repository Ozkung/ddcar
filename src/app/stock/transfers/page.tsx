import { prisma } from '@/lib/prisma'
import TransfersTable from '@/features/stock/components/TransfersTable'
import { hasPermission, PERMISSIONS } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'

export default async function TransfersPage() {
  const access = await requirePagePermission(PERMISSIONS.STOCK_VIEW, '/')
  const { shopId } = access

  const [branchTransfers, partnerTransfers] = await Promise.all([
    prisma.stockTransfer.findMany({
      where: { OR: [{ fromShopId: shopId }, { toShopId: shopId }], type: 'BRANCH' },
      include: {
        fromShop: { select: { name: true } },
        toShop:   { select: { name: true } },
        items:    { include: { stockItem: { select: { name: true, unit: true } } } },
        disputes: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.stockTransfer.findMany({
      where: { OR: [{ fromShopId: shopId }, { toShopId: shopId }], type: 'PARTNER_SALE' },
      include: {
        fromShop: { select: { name: true } },
        toShop:   { select: { name: true } },
        items:    { include: { stockItem: { select: { name: true, unit: true } } } },
        disputes: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return (
    <div style={{ padding: '1.5rem 2rem' }}>
      <TransfersTable
        branchTransfers={branchTransfers.map(t => ({ ...t, unitPrice: t.unitPrice === null ? null : Number(t.unitPrice) }))}
        partnerTransfers={partnerTransfers.map(t => ({ ...t, unitPrice: t.unitPrice === null ? null : Number(t.unitPrice) }))}
        currentShopId={shopId}
        canManage={hasPermission(access, PERMISSIONS.STOCK_MANAGE)}
      />
    </div>
  )
}
