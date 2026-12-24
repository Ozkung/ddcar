'use server'

import { prisma } from '@/lib/prisma'

/**
 * Public LIFF bootstrap data. Only exposes what the page already renders, so it
 * is safe to call before the visitor has any session.
 */
export async function getLiffConfig(shopCode: string): Promise<{ liffId: string | null; shopName: string | null }> {
  const code = shopCode?.trim()
  if (!code) return { liffId: null, shopName: null }
  const shop = await prisma.shop.findUnique({
    where: { refCode: code },
    select: { lineLiffId: true, name: true },
  })
  return { liffId: shop?.lineLiffId?.trim() || null, shopName: shop?.name ?? null }
}
