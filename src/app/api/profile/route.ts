import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import type { Gender } from '@prisma/client'

const GENDERS: Gender[] = ['MALE', 'FEMALE', 'OTHER']

export async function GET() {
  // No permission argument: this only ever touches the caller's own row. Going
  // through requireApiPermission still resolves access live, so a deactivated
  // user cannot keep working off an 8-hour-old token.
  const authResult = await requireApiPermission()
  if (!authResult.ok) return authResult.response

  const user = await prisma.user.findUnique({
    where: { id: authResult.access.userId },
    select: {
      id: true, name: true, email: true, phone: true,
      birthDate: true, gender: true, avatar: true,
    },
  })
  if (!user) return NextResponse.json({ error: 'ไม่พบข้อมูล' }, { status: 404 })

  return NextResponse.json(user)
}

export async function PATCH(req: NextRequest) {
  const authResult = await requireApiPermission()
  if (!authResult.ok) return authResult.response

  const body = await req.json()
  const { name, phone, birthDate, gender } = body

  if (!name?.trim() || !phone?.trim()) {
    return NextResponse.json({ error: 'กรุณากรอกชื่อและเบอร์โทร' }, { status: 422 })
  }
  if (gender !== undefined && gender !== null && !GENDERS.includes(gender)) {
    return NextResponse.json({ error: 'เพศไม่ถูกต้อง' }, { status: 422 })
  }

  let parsedBirthDate: Date | null = null
  if (birthDate) {
    parsedBirthDate = new Date(birthDate)
    if (isNaN(parsedBirthDate.getTime())) {
      return NextResponse.json({ error: 'รูปแบบวันเกิดไม่ถูกต้อง' }, { status: 422 })
    }
  }

  const user = await prisma.user.update({
    where: { id: authResult.access.userId },
    data: {
      name: name.trim(),
      phone: phone.trim(),
      birthDate: parsedBirthDate,
      gender: (gender ?? null) as Gender | null,
    },
    select: {
      id: true, name: true, email: true, phone: true,
      birthDate: true, gender: true, avatar: true,
    },
  })

  return NextResponse.json(user)
}
