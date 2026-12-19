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
        totalPrice: Number(job.totalPrice),
        createdAt: job.createdAt.toISOString(),
      }}
      currentShopId={shopId}
    />
  )
}
