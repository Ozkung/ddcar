import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

export async function GET(_req: NextRequest) {
  try {
    const authResult = await requireApiPermission(PERMISSIONS.JOBS_INCOMING_VIEW)
    if (!authResult.ok) return authResult.response
    const { shopId } = authResult.access

    const TERMINAL_JOB_STATUSES = ['ส่งมอบและเก็บเงินแล้ว', 'ยกเลิกรายการแล้ว']

    const includeClause = {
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
    }

    const [pending, accepted] = await Promise.all([
      prisma.jobTransfer.findMany({
        where: { toShopId: shopId, status: 'PENDING' },
        include: includeClause,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.jobTransfer.findMany({
        where: {
          toShopId: shopId,
          status: 'ACCEPTED',
          job: { status: { notIn: TERMINAL_JOB_STATUSES } },
        },
        include: includeClause,
        orderBy: { createdAt: 'desc' },
      }),
    ])

    return Response.json([...pending, ...accepted])
  } catch (err) {
    console.error('[GET /api/jobs/incoming]', err)
    return Response.json({ error: 'Internal server error' }, { status: 500 })
  }
}
