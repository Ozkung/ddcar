'use server'

import { readFile, unlink } from 'fs/promises'
import path from 'path'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { BusinessError } from '@/features/shared/transactions'
import { PERMISSIONS, hasPermission } from '@/features/rbac/permissions'
import { getCurrentAccess } from '@/features/rbac/rbac.service'
import { decryptLineSecret } from './crypto'
import {
  parseAreas,
  toLinePayload,
  validateRichMenu,
  type RichMenuArea,
  type RichMenuInput,
} from './rich-menu'
import {
  clearDefaultRichMenu,
  createRichMenu,
  deleteRichMenu,
  setDefaultRichMenu,
  uploadRichMenuImage,
} from './line-api'

const UPLOADS_DIR = process.env.UPLOADS_DIR || '/uploads'
const PAGE_PATH = '/admin/setup/rich-menu'

export type RichMenuDTO = {
  id: string
  name: string
  chatBarText: string
  layoutKey: string
  selected: boolean
  isDefault: boolean
  sizeWidth: number
  sizeHeight: number
  imageFilename: string | null
  imageUrl: string | null
  areas: RichMenuArea[]
  lineRichMenuId: string | null
  lastSyncedAt: string | null
  createdAt: string
}

type Result<T = unknown> = ({ ok: true } & T) | { ok: false; error: string }

function failure(error: unknown): { ok: false; error: string } {
  if (error instanceof BusinessError) return { ok: false, error: error.message }
  console.error('[rich-menu]', error)
  return { ok: false, error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' }
}

async function requireAccess() {
  const access = await getCurrentAccess()
  if (!access || !hasPermission(access, PERMISSIONS.SETTINGS_LINE_OA)) {
    throw new BusinessError('ไม่มีสิทธิ์จัดการ Rich Menu', 403)
  }
  return access
}

function imageDir(shopId: string) {
  return path.join(UPLOADS_DIR, 'rich-menus', shopId)
}

function toDTO(row: {
  id: string; name: string; chatBarText: string; layoutKey: string
  selected: boolean; isDefault: boolean; sizeWidth: number; sizeHeight: number
  imageFilename: string | null; areas: unknown; lineRichMenuId: string | null
  lastSyncedAt: Date | null; createdAt: Date; shopId: string
}): RichMenuDTO {
  return {
    id: row.id,
    name: row.name,
    chatBarText: row.chatBarText,
    layoutKey: row.layoutKey,
    selected: row.selected,
    isDefault: row.isDefault,
    sizeWidth: row.sizeWidth,
    sizeHeight: row.sizeHeight,
    imageFilename: row.imageFilename,
    imageUrl: row.imageFilename
      ? `/api/uploads/rich-menus/${row.shopId}/${row.imageFilename}`
      : null,
    areas: parseAreas(row.areas),
    lineRichMenuId: row.lineRichMenuId,
    lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function listRichMenus(): Promise<RichMenuDTO[]> {
  const access = await requireAccess()
  const rows = await prisma.lineRichMenu.findMany({
    where: { shopId: access.shopId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
  })
  return rows.map(toDTO)
}

export async function createRichMenuDraft(input: RichMenuInput): Promise<Result<{ menu: RichMenuDTO }>> {
  try {
    const access = await requireAccess()
    const valid = validateRichMenu(input)
    const row = await prisma.lineRichMenu.create({
      data: { shopId: access.shopId, ...valid, areas: valid.areas as never },
    })
    revalidatePath(PAGE_PATH)
    return { ok: true, menu: toDTO(row) }
  } catch (error) {
    return failure(error)
  }
}

export async function updateRichMenuDraft(id: string, input: RichMenuInput): Promise<Result<{ menu: RichMenuDTO }>> {
  try {
    const access = await requireAccess()
    const existing = await prisma.lineRichMenu.findFirst({
      where: { id, shopId: access.shopId },
      select: { id: true, layoutKey: true, imageFilename: true },
    })
    if (!existing) throw new BusinessError('ไม่พบเมนูนี้', 404)

    const valid = validateRichMenu(input)
    // The image is cut to the layout's grid, so a layout change invalidates it.
    const layoutChanged = valid.layoutKey !== existing.layoutKey

    const row = await prisma.lineRichMenu.update({
      where: { id },
      data: {
        ...valid,
        areas: valid.areas as never,
        ...(layoutChanged ? { imageFilename: null } : {}),
        // Any edit makes the copy on LINE stale; it has to be pushed again.
        lineRichMenuId: null,
        lastSyncedAt: null,
        isDefault: false,
      },
    })
    if (layoutChanged && existing.imageFilename) {
      await unlink(path.join(imageDir(access.shopId), existing.imageFilename)).catch(() => {})
    }
    revalidatePath(PAGE_PATH)
    return { ok: true, menu: toDTO(row) }
  } catch (error) {
    return failure(error)
  }
}

export async function deleteRichMenuById(id: string): Promise<Result<unknown>> {
  try {
    const access = await requireAccess()
    const existing = await prisma.lineRichMenu.findFirst({
      where: { id, shopId: access.shopId },
      select: { id: true, imageFilename: true, lineRichMenuId: true },
    })
    if (!existing) throw new BusinessError('ไม่พบเมนูนี้', 404)

    // Remove it from LINE first; leaving an orphan there counts against the
    // channel's rich-menu quota and may still be served to users.
    if (existing.lineRichMenuId) {
      const token = await channelToken(access.shopId).catch(() => null)
      if (token) await deleteRichMenu(token, existing.lineRichMenuId).catch(() => {})
    }

    await prisma.lineRichMenu.delete({ where: { id } })
    if (existing.imageFilename) {
      await unlink(path.join(imageDir(access.shopId), existing.imageFilename)).catch(() => {})
    }
    revalidatePath(PAGE_PATH)
    return { ok: true }
  } catch (error) {
    return failure(error)
  }
}

async function channelToken(shopId: string): Promise<string> {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { lineAccessToken: true },
  })
  if (!shop?.lineAccessToken) {
    throw new BusinessError('ยังไม่ได้ตั้งค่า Channel Access Token ที่หน้า Setup LINE OA', 422)
  }
  return decryptLineSecret(shop.lineAccessToken)
}

/** Creates the menu on LINE, uploads its image, and optionally makes it default. */
export async function syncRichMenuToLine(id: string, makeDefault: boolean): Promise<Result<{ menu: RichMenuDTO }>> {
  try {
    const access = await requireAccess()
    const row = await prisma.lineRichMenu.findFirst({ where: { id, shopId: access.shopId } })
    if (!row) throw new BusinessError('ไม่พบเมนูนี้', 404)
    if (!row.imageFilename) throw new BusinessError('กรุณาอัปโหลดรูปเมนูก่อนส่งขึ้น LINE', 422)

    const areas = parseAreas(row.areas)
    if (areas.length === 0) throw new BusinessError('เมนูนี้ยังไม่มีช่องที่ตั้งค่าไว้', 422)

    const file = path.join(imageDir(access.shopId), row.imageFilename)
    const image = await readFile(file).catch(() => {
      throw new BusinessError('ไม่พบไฟล์รูปเมนู กรุณาอัปโหลดใหม่', 422)
    })
    const contentType = row.imageFilename.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg'

    const token = await channelToken(access.shopId)

    // Replace rather than update: LINE rich menus are immutable once created.
    const previousLineId = row.lineRichMenuId
    const lineRichMenuId = await createRichMenu(token, toLinePayload({ ...row, areas }))
    await uploadRichMenuImage(token, lineRichMenuId, image, contentType)
    if (makeDefault) await setDefaultRichMenu(token, lineRichMenuId)
    if (previousLineId) await deleteRichMenu(token, previousLineId).catch(() => {})

    const updated = await prisma.$transaction(async tx => {
      if (makeDefault) {
        await tx.lineRichMenu.updateMany({
          where: { shopId: access.shopId, NOT: { id } },
          data: { isDefault: false },
        })
      }
      return tx.lineRichMenu.update({
        where: { id },
        data: { lineRichMenuId, lastSyncedAt: new Date(), ...(makeDefault ? { isDefault: true } : {}) },
      })
    })

    revalidatePath(PAGE_PATH)
    return { ok: true, menu: toDTO(updated) }
  } catch (error) {
    return failure(error)
  }
}

export async function unsetDefaultRichMenu(id: string): Promise<Result<unknown>> {
  try {
    const access = await requireAccess()
    const row = await prisma.lineRichMenu.findFirst({
      where: { id, shopId: access.shopId },
      select: { id: true, isDefault: true },
    })
    if (!row) throw new BusinessError('ไม่พบเมนูนี้', 404)
    if (!row.isDefault) throw new BusinessError('เมนูนี้ไม่ได้ถูกตั้งเป็นค่าเริ่มต้นอยู่แล้ว', 422)

    await clearDefaultRichMenu(await channelToken(access.shopId))
    await prisma.lineRichMenu.update({ where: { id }, data: { isDefault: false } })
    revalidatePath(PAGE_PATH)
    return { ok: true }
  } catch (error) {
    return failure(error)
  }
}
