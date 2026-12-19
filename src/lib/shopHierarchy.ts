import { prisma } from '@/lib/prisma'
import type { Prisma } from '@prisma/client'

const MAX_DEPTH = 20

export async function getRootShopId(shopId: string, db: Pick<Prisma.TransactionClient, 'shop'> = prisma): Promise<string> {
  let current: { id: string; parentId: string | null } | null = await db.shop.findUnique({
    where: { id: shopId },
    select: { id: true, parentId: true },
  })
  if (!current) throw new Error(`Shop not found: ${shopId}`)

  let depth = 0
  while (current.parentId) {
    if (depth++ >= MAX_DEPTH) {
      throw new Error(`Shop hierarchy exceeds max depth (possible circular parentId): ${shopId}`)
    }
    const parent: { id: string; parentId: string | null } | null = await db.shop.findUnique({
      where: { id: current.parentId },
      select: { id: true, parentId: true },
    })
    if (!parent) break
    current = parent
  }

  return current.id
}
