import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { rateLimit, resetRateLimit } from '@/lib/rate-limit'
import bcrypt from 'bcryptjs'

export async function POST(req: NextRequest) {
  const authResult = await requireApiPermission()
  if (!authResult.ok) return authResult.response
  const userId = authResult.access.userId

  // Bounds guessing the current password from a hijacked session.
  const throttleKey = `password:${userId}`
  const limit = rateLimit(throttleKey, 10, 15 * 60 * 1000)
  if (!limit.allowed) {
    return NextResponse.json({ error: 'ลองใหม่อีกครั้งภายหลัง' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } })
  }

  const { currentPassword, newPassword } = await req.json()

  if (!currentPassword || !newPassword) {
    return NextResponse.json({ error: 'กรุณากรอกข้อมูลให้ครบ' }, { status: 422 })
  }
  if ((newPassword as string).length < 8) {
    return NextResponse.json({ error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร' }, { status: 422 })
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { password: true },
  })
  if (!user) return NextResponse.json({ error: 'ไม่พบข้อมูล' }, { status: 404 })

  const valid = await bcrypt.compare(currentPassword, user.password)
  if (!valid) {
    return NextResponse.json({ error: 'รหัสผ่านเดิมไม่ถูกต้อง' }, { status: 400 })
  }

  resetRateLimit(throttleKey)
  const hashedPassword = await bcrypt.hash(newPassword, 12)
  await prisma.user.update({
    where: { id: userId },
    // Bumping the version invalidates every token already issued for this user,
    // including the one making this request.
    data: { password: hashedPassword, sessionVersion: { increment: 1 } },
  })

  return NextResponse.json({ success: true })
}
