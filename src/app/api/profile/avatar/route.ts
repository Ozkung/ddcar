import { NextRequest, NextResponse } from 'next/server'
import { writeFile, mkdir, unlink } from 'fs/promises'
import path from 'path'
import { randomUUID } from 'crypto'
import { prisma } from '@/lib/prisma'
import { requireApiPermission } from '@/features/rbac/rbac.service'

const UPLOADS_DIR   = process.env.UPLOADS_DIR || '/uploads'
const MAX_SIZE       = 5 * 1024 * 1024 // 5 MB
const ALLOWED_TYPES  = new Set(['image/jpeg', 'image/png', 'image/webp'])
const EXT_MAP: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png':  'png',
  'image/webp': 'webp',
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireApiPermission()
    if (!authResult.ok) return authResult.response
    const userId = authResult.access.userId

    const formData = await request.formData()
    const file = formData.get('avatar') as File | null
    if (!file) return NextResponse.json({ error: 'ไม่พบไฟล์รูปภาพ' }, { status: 422 })

    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json({ error: `ไม่รองรับไฟล์ประเภทนี้: ${file.type}` }, { status: 422 })
    }
    if (file.size > MAX_SIZE) {
      return NextResponse.json({ error: 'ไฟล์ใหญ่เกินไป (สูงสุด 5 MB)' }, { status: 422 })
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { avatar: true },
    })
    if (!user) return NextResponse.json({ error: 'ไม่พบข้อมูล' }, { status: 404 })

    const ext      = EXT_MAP[file.type]
    const filename = `${randomUUID()}.${ext}`
    const buffer   = Buffer.from(await file.arrayBuffer())

    const userDir = path.join(UPLOADS_DIR, 'avatars', userId)
    await mkdir(userDir, { recursive: true })
    await writeFile(path.join(userDir, filename), buffer)

    if (user.avatar) {
      // Defence in depth: only this route writes `avatar`, but a traversal
      // value reaching here would otherwise delete an arbitrary file.
      const previous = path.basename(user.avatar)
      if (previous === user.avatar) await unlink(path.join(userDir, previous)).catch(() => {})
    }

    await prisma.user.update({
      where: { id: userId },
      data: { avatar: filename },
    })

    return NextResponse.json({ avatar: filename }, { status: 201 })
  } catch (err) {
    console.error('[POST /api/profile/avatar]', err)
    return NextResponse.json({ error: 'เกิดข้อผิดพลาด' }, { status: 500 })
  }
}
