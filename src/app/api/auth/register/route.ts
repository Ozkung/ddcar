import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import { createShopWithRefCode } from '@/lib/refCode'
import { getSystemRoleId } from '@/features/rbac/rbac.service'
import { SYSTEM_ROLE_CODES } from '@/features/rbac/permissions'
import { clientIp, rateLimit } from '@/lib/rate-limit'

export async function POST(req: Request) {
  try {
    const limit = rateLimit(`register:${clientIp(req.headers)}`, 5, 60 * 60 * 1000)
    if (!limit.allowed) {
      return NextResponse.json({ error: 'ลองใหม่อีกครั้งภายหลัง' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } })
    }

    const { firstName, lastName, shopName, email, password, phone, birthDate } = await req.json()

    if (!firstName || !lastName || !shopName || !email || !password || !phone || !birthDate) {
      return NextResponse.json({ error: 'กรุณากรอกข้อมูลให้ครบถ้วน' }, { status: 400 })
    }

    if ((password as string).length < 8) {
      return NextResponse.json({ error: 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร' }, { status: 400 })
    }

    if (!(email as string).includes('@')) {
      return NextResponse.json({ error: 'รูปแบบ Email ไม่ถูกต้อง' }, { status: 400 })
    }

    const normalizedEmail = (email as string).trim().toLowerCase()

    const existing = await prisma.user.findFirst({ where: { email: normalizedEmail, role: { loginScope: 'ADMIN' } } })
    if (existing) {
      return NextResponse.json({ error: 'Email นี้ถูกใช้งานแล้ว' }, { status: 409 })
    }

    // Match the cost factor used everywhere else (setup, admin user creation).
    const hashedPassword = await bcrypt.hash(password as string, 12)

    const parsedDate = new Date(birthDate as string)
    if (isNaN(parsedDate.getTime())) {
      return NextResponse.json({ error: 'รูปแบบวันเกิดไม่ถูกต้อง' }, { status: 400 })
    }

    await createShopWithRefCode(refCode => prisma.$transaction(async (tx) => {
      const shopAdminRoleId = await getSystemRoleId(SYSTEM_ROLE_CODES.SHOP_ADMIN, tx)
      const shop = await tx.shop.create({
        data: { refCode, name: shopName as string },
      })
      await tx.user.create({
        data: {
          email: normalizedEmail,
          password: hashedPassword,
          name: `${firstName} ${lastName}`.trim(),
          roleId: shopAdminRoleId,
          shopId: shop.id,
          phone: phone as string,
          birthDate: parsedDate,
        },
      })
    }))

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[register]', err)
    return NextResponse.json({ error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' }, { status: 500 })
  }
}
