import { prisma } from '@/lib/prisma'

export async function getRootShopId(shopId: string): Promise<string> {
  let current: { id: string; parentId: string | null } | null = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { id: true, parentId: true },
  })
  if (!current) throw new Error(`Shop not found: ${shopId}`)

  while (current.parentId) {
    const parent: { id: string; parentId: string | null } | null = await prisma.shop.findUnique({
      where: { id: current.parentId },
      select: { id: true, parentId: true },
    })
    if (!parent) break
    current = parent
  }

  return current.id
}
