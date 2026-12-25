import { notFound, redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import ReceiptContent from './ReceiptContent'

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await auth()
  if (!session) redirect('/login')
  const shopId = session.user.shopId

  const job = await prisma.job.findFirst({
    where: {
      id,
      OR: [
        { shopId },
        { transfer: { toShopId: shopId, status: 'ACCEPTED' } },
      ],
    },
    include: {
      images: true,
      shop: { select: { name: true, refCode: true } },
      member: { select: { name: true, memberCode: true } },
      vehicle: { select: { brand: true, model: true, year: true, color: true, vin: true } },
      assignedUser: { select: { name: true } },
      creator: { select: { name: true } },
      jobParts: {
        where: { quantity: { gt: 0 } },
        select: { id: true, quantity: true, stockItem: { select: { name: true, unit: true } } },
      },
      transfer: {
        include: {
          fromShop: { select: { name: true, refCode: true } },
          toShop:   { select: { name: true, refCode: true } },
        },
      },
    },
  })

  if (!job) notFound()

  return (
    <ReceiptContent
      job={{
        ...job,
        // The printed header names the shop that owns the job; a job seen from
        // the destination of a transfer still carries its origin.
        shop: job.shop ?? { name: 'ดีดีช่างยนต์', refCode: '' },
        totalPrice: Number(job.totalPrice),
        createdAt: job.createdAt.toISOString(),
      }}
      currentShopId={shopId}
    />
  )
}
