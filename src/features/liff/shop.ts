import { prisma } from '@/lib/prisma'

export async function getLiffShop(code?: string) {
  if (!code) return null
  return prisma.shop.findUnique({ where: { refCode: code }, select: { name: true, refCode: true, lineLiffId: true } })
}
