import { moneyResponse } from '@/features/shared/money'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { createJob } from '@/features/jobs/job.service'
import { businessResponse } from '@/features/shared/http'
import { getRootShopId } from '@/lib/shopHierarchy'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

export async function POST(request: NextRequest) {
  const authResult = await requireApiPermission(PERMISSIONS.JOBS_CREATE)
  if (!authResult.ok) return authResult.response
  try {
    const body = await request.json()
    const rootShopId = await getRootShopId(authResult.access.shopId)
    const job = await createJob(body, authResult.access.shopId, authResult.access.userId, rootShopId)
    return moneyResponse(job, { status: 201 })
  } catch (error) {
    return businessResponse(error)
  }
}

/* ─── GET /api/jobs ──────────────────────────────────────────────────────── */
export async function GET(request: NextRequest) {
  try {
    const authResult = await requireApiPermission(PERMISSIONS.JOBS_VIEW)
    if (!authResult.ok) return authResult.response
    const { shopId } = authResult.access

    const { searchParams } = new URL(request.url)
    const pageRaw     = Number(searchParams.get('page')     || '1')
    const pageSizeRaw = Number(searchParams.get('pageSize') || '20')
    const page     = isNaN(pageRaw)     ? 1   : Math.max(1, pageRaw)
    const pageSize = isNaN(pageSizeRaw) ? 20  : Math.min(100, Math.max(1, pageSizeRaw))
    const search   = searchParams.get('search')   || ''
    const status   = searchParams.get('status')   || ''
    const dateFrom = searchParams.get('dateFrom') || ''
    const dateTo   = searchParams.get('dateTo')   || ''

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const where: any = { shopId }

    if (search) {
      where.OR = [
        { customerName: { contains: search, mode: 'insensitive' } },
        { licensePlate: { contains: search, mode: 'insensitive' } },
      ]
    }
    if (status)   where.status = status
    if (dateFrom || dateTo) {
      where.date = {}
      if (dateFrom) where.date.gte = dateFrom
      if (dateTo)   where.date.lte = dateTo
    }

    const [data, total] = await Promise.all([
      prisma.job.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          images: { select: { id: true, filename: true } },
          transfer: {
            select: {
              status: true,
              toShop: { select: { name: true, refCode: true } },
              fromShop: { select: { name: true, refCode: true } },
            },
          },
        },
      }),
      prisma.job.count({ where }),
    ])

    return moneyResponse({ data, total, page, pageSize })
  } catch (err) {
    console.error('[GET /api/jobs]', err)
    return moneyResponse({ error: 'Internal server error' }, { status: 500 })
  }
}
