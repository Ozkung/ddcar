import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { clientIp, rateLimit } from '@/lib/rate-limit'

export async function POST(req: NextRequest) {
  // Ref codes are only 5 characters from a 32-letter alphabet, so an
  // unthrottled endpoint hands over the full shop directory.
  const limit = rateLimit(`verify-shop:${clientIp(req.headers)}`, 20, 10 * 60 * 1000)
  if (!limit.allowed) {
    return Response.json({ error: 'ลองใหม่อีกครั้งภายหลัง' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } })
  }

  const body = await req.json()
  const refCode = String(body.refCode || '').toUpperCase().trim()

  if (!refCode || refCode.length !== 5) {
    return Response.json({ error: 'รหัสร้านต้องมี 5 หลัก' }, { status: 422 })
  }

  const shop = await prisma.shop.findUnique({
    where: { refCode },
    select: { name: true },
  })

  if (!shop) {
    return Response.json({ error: 'ไม่พบรหัสร้านนี้ในระบบ' }, { status: 404 })
  }

  return Response.json({ shopName: shop.name })
}
