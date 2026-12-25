import { NextRequest, NextResponse } from 'next/server'
import { readFile } from 'fs/promises'
import path from 'path'
import { prisma } from '@/lib/prisma'
import { requireApiPermission } from '@/features/rbac/rbac.service'

const UPLOADS_DIR = process.env.UPLOADS_DIR || '/uploads'

const CONTENT_TYPES: Record<string, string> = {
  jpg:  'image/jpeg',
  jpeg: 'image/jpeg',
  png:  'image/png',
  webp: 'image/webp',
}

function notFound() {
  return NextResponse.json({ error: 'ไม่พบข้อมูล' }, { status: 404 })
}

/**
 * Uploads live under `avatars/<userId>/<file>`, `rich-menus/<shopId>/<file>`
 * or `<jobId>/<file>`. Every owner is shop-scoped, so resolve the owner and
 * check it against the caller's shop: a session alone must not grant access to
 * another shop's files.
 */
async function callerMayRead(
  segments: string[],
  access: { shopId: string; userId: string; isSuperAdmin: boolean },
): Promise<boolean> {
  if (access.isSuperAdmin) return true

  if (segments[0] === 'rich-menus') {
    return segments[1] === access.shopId
  }

  if (segments[0] === 'avatars') {
    const ownerId = segments[1]
    if (!ownerId) return false
    if (ownerId === access.userId) return true
    const owner = await prisma.user.findFirst({
      where: { id: ownerId, shopId: access.shopId },
      select: { id: true },
    })
    return owner !== null
  }

  const jobId = segments[0]
  if (!jobId) return false
  const job = await prisma.job.findFirst({
    where: {
      id: jobId,
      OR: [
        { shopId: access.shopId },
        { transfer: { toShopId: access.shopId, status: 'ACCEPTED' } },
      ],
    },
    select: { id: true },
  })
  return job !== null
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: pathSegments } = await params
  try {
    const authResult = await requireApiPermission()
    if (!authResult.ok) return authResult.response

    const requested = path.join(UPLOADS_DIR, ...pathSegments)
    const resolved  = path.resolve(requested)
    const base      = path.resolve(UPLOADS_DIR)

    // Prevent path traversal attacks
    if (!resolved.startsWith(base + path.sep) && resolved !== base) {
      return NextResponse.json({ error: 'ไม่มีสิทธิ์ดำเนินการ' }, { status: 403 })
    }

    if (!await callerMayRead(pathSegments, authResult.access)) return notFound()

    const buffer      = await readFile(resolved)
    const ext         = path.extname(resolved).slice(1).toLowerCase()
    const contentType  = CONTENT_TYPES[ext] ?? 'application/octet-stream'

    return new NextResponse(buffer, {
      headers: {
        'Content-Type': contentType,
        // These are visitor-supplied files: never let the browser sniff a
        // different type out of them, and never render them inline as a
        // document on this origin.
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
        // Private: the response depends on who is asking.
        'Cache-Control': 'private, max-age=31536000, immutable',
      },
    })
  } catch {
    return notFound()
  }
}
