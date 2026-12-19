import { prisma } from '@/lib/prisma'
import StockTable from '@/features/stock/components/StockTable'
import { hasPermission, PERMISSIONS } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'

export default async function StockPage() {
  const access = await requirePagePermission(PERMISSIONS.STOCK_VIEW, '/')

  const items = await prisma.stockItem.findMany({
    where: { shopId: access.shopId },
    orderBy: { name: 'asc' },
  })

  const data = items.map(i => ({ ...i, costPrice: Number(i.costPrice), availableQty: i.quantity - i.reserved }))
  const canEdit = hasPermission(access, PERMISSIONS.STOCK_MANAGE)

  return (
    <div style={{ padding: '1.5rem 2rem' }}>
      <StockTable items={data} canEdit={canEdit} />
    </div>
  )
}
