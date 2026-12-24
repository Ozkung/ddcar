import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

// A shop's whole job history is built in memory before it is sent, so cap it.
const MAX_ROWS = 20000

function csvEscape(v: unknown): string {
  let s = String(v ?? '')
  // Customer names and notes are free text: a leading =, +, - or @ makes Excel
  // and Sheets evaluate the cell as a formula when the file is opened.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return `"${s.replace(/"/g, '""')}"`
}

export async function GET(request: NextRequest) {
  try {
    // The export carries customer names and phone numbers for the whole shop,
    // so it needs the same permission as reading the job list.
    const authResult = await requireApiPermission(PERMISSIONS.JOBS_VIEW)
    if (!authResult.ok) return authResult.response
    const { shopId } = authResult.access

    const { searchParams } = new URL(request.url)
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

    const jobs = await prisma.job.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: MAX_ROWS,
    })

    const HEADERS = [
      'jobNo','date','time','customerName','phone',
      'licensePlate','odometer','symptoms','notes',
      'cause','totalPrice','status','createdAt',
    ]

    const rows = jobs.map(j =>
      [
        j.jobNo, j.date, j.time, j.customerName, j.phone,
        j.licensePlate, j.odometer, j.symptoms.join('; '), j.notes ?? '',
        j.cause, j.totalPrice, j.status, j.createdAt.toISOString(),
      ].map(csvEscape).join(',')
    )

    const csv = '﻿' + [HEADERS.join(','), ...rows].join('\r\n') // BOM for Excel Thai
    const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    const truncated = jobs.length === MAX_ROWS

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="jobs-${dateStamp}.csv"`,
        'Cache-Control': 'no-store',
        ...(truncated ? { 'X-Export-Truncated': String(MAX_ROWS) } : {}),
      },
    })
  } catch (err) {
    console.error('[GET /api/jobs/export]', err)
    return NextResponse.json({ error: 'เกิดข้อผิดพลาดในระบบ' }, { status: 500 })
  }
}
