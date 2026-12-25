import { NextRequest, NextResponse } from 'next/server'
import { writeFile, mkdir, unlink } from 'fs/promises'
import path from 'path'
import { randomUUID } from 'crypto'
import { prisma } from '@/lib/prisma'
import { businessResponse } from '@/features/shared/http'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES, findLayout, readImageDimensions } from '@/features/line-oa/rich-menu'

const UPLOADS_DIR = process.env.UPLOADS_DIR || '/uploads'
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png' }

/**
 * A rich-menu image goes through a route rather than a server action: LINE caps
 * it at 1 MB, which is exactly the default server-action body limit, so the
 * largest valid file would be rejected before reaching any handler.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.SETTINGS_LINE_OA)
    if (!authResult.ok) return authResult.response
    const { shopId } = authResult.access

    const menu = await prisma.lineRichMenu.findFirst({
      where: { id, shopId },
      select: { id: true, layoutKey: true, imageFilename: true },
    })
    if (!menu) return NextResponse.json({ error: 'ไม่พบเมนูนี้' }, { status: 404 })

    const formData = await request.formData()
    const file = formData.get('image') as File | null
    if (!file) return NextResponse.json({ error: 'ไม่พบไฟล์รูปภาพ' }, { status: 422 })

    if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
      return NextResponse.json({ error: 'รองรับเฉพาะไฟล์ JPEG หรือ PNG' }, { status: 422 })
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json({ error: 'ไฟล์ต้องไม่เกิน 1 MB ตามข้อกำหนดของ LINE' }, { status: 422 })
    }

    const layout = findLayout(menu.layoutKey)
    const buffer = Buffer.from(await file.arrayBuffer())

    const dimensions = readImageDimensions(buffer, file.type)
    if (!dimensions) {
      return NextResponse.json({ error: 'อ่านขนาดรูปไม่ได้ ไฟล์อาจเสียหาย' }, { status: 422 })
    }
    if (dimensions.width !== layout.width || dimensions.height !== layout.height) {
      return NextResponse.json({
        error: `ขนาดรูปต้องเป็น ${layout.width}×${layout.height} พิกเซล (ไฟล์นี้ ${dimensions.width}×${dimensions.height})`,
      }, { status: 422 })
    }

    const filename = `${randomUUID()}.${EXT[file.type]}`
    const dir = path.join(UPLOADS_DIR, 'rich-menus', shopId)
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, filename), buffer)

    await prisma.lineRichMenu.update({
      where: { id },
      // A new image means the copy on LINE is stale.
      data: { imageFilename: filename, lineRichMenuId: null, lastSyncedAt: null, isDefault: false },
    })

    if (menu.imageFilename) {
      const previous = path.basename(menu.imageFilename)
      if (previous === menu.imageFilename) await unlink(path.join(dir, previous)).catch(() => {})
    }

    return NextResponse.json({
      filename,
      url: `/api/uploads/rich-menus/${shopId}/${filename}`,
    }, { status: 201 })
  } catch (error) {
    return businessResponse(error)
  }
}
