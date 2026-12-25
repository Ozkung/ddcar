import { redirect, notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import EditForm from '@/features/jobs/components/EditForm'
import { isClosedStatus } from '@/features/jobs/job-status'
import { PERMISSIONS, hasPermission } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'

export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const access = await requirePagePermission([PERMISSIONS.JOBS_EDIT_ANY, PERMISSIONS.JOBS_EDIT_OWN], '/report')
  const { shopId } = access

  // Check if this is a destination-shop view
  const transfer = await prisma.jobTransfer.findFirst({
    where: { jobId: id, toShopId: shopId, status: 'ACCEPTED' },
    include: { fromShop: { select: { name: true } } },
  })

  const isDestinationShop = !!transfer
  const fromShopName = transfer?.fromShop.name ?? ''

  // Verify access: must be owner OR destination shop
  const job = await prisma.job.findFirst({
    where: isDestinationShop ? { id } : { id, shopId },
    select: { id: true, status: true, transfer: { select: { status: true } } },
  })
  if (!job) notFound()

  // Block source shop from editing while transfer is in-flight
  if (!isDestinationShop) {
    const transferStatus = job.transfer?.status
    if (transferStatus === 'PENDING' || transferStatus === 'ACCEPTED') {
      redirect(`/receipt/${id}`)
    }
  }

  // A closed job opens only for text corrections, and only with the permission.
  const isClosed = isClosedStatus(job.status)
  const canEditClosedFull = hasPermission(access, PERMISSIONS.JOBS_EDIT_CLOSED_FULL)
  const canEditClosed = canEditClosedFull || hasPermission(access, PERMISSIONS.JOBS_EDIT_CLOSED)
  if (isClosed && !canEditClosed) redirect(`/receipt/${id}`)

  return (
    <EditForm
      isDestinationShop={isDestinationShop}
      fromShopName={fromShopName}
      isClosed={isClosed}
      canEditClosedFull={canEditClosedFull}
    />
  )
}
