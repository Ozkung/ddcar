import { prisma } from '@/lib/prisma'
import { hasPermission, PERMISSIONS } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'
import IncomingJobsTable from './IncomingJobsTable'

export default async function IncomingJobsPage() {
  const access = await requirePagePermission(PERMISSIONS.JOBS_INCOMING_VIEW, '/')

  const transfers = await prisma.jobTransfer.findMany({
    where: {
      toShopId: access.shopId,
      status: { in: ['PENDING', 'ACCEPTED'] },
    },
    include: {
      job: {
        select: {
          id: true,
          jobNo: true,
          customerName: true,
          licensePlate: true,
          status: true,
          date: true,
        },
      },
      fromShop: { select: { name: true, refCode: true } },
    },
    orderBy: { createdAt: 'desc' },
  })

  const canManage = hasPermission(access, PERMISSIONS.JOBS_INCOMING_MANAGE)

  type ClientTransfer = Parameters<typeof IncomingJobsTable>[0]['transfers'][number]
  const clientTransfers = transfers as unknown as ClientTransfer[]

  return (
    <div style={{ padding: '1.5rem 2rem' }}>
      <IncomingJobsTable transfers={clientTransfers} canManage={canManage} />
    </div>
  )
}
