import { randomInt } from 'crypto'
import { prisma } from './prisma'

// Charset excludes visually confusing characters: O (oh), 0 (zero), I (eye), 1 (one)
const CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function randomRefCode(): string {
  let code = ''
  for (let i = 0; i < 5; i++) {
    // Not Math.random: the ref code is half of the staff sign-in identity, and
    // /api/auth/verify-shop turns a guessed code into a shop name.
    code += CHARSET[randomInt(CHARSET.length)]
  }
  return code
}

/**
 * Picks a code not yet taken.
 *
 * This is check-then-create and therefore racy on its own. Callers that create
 * the shop must handle a unique violation on `refCode` by retrying, which is
 * what `createShopWithRefCode` does.
 */
export async function generateRefCode(maxRetries = 10): Promise<string> {
  for (let i = 0; i < maxRetries; i++) {
    const code = randomRefCode()
    const existing = await prisma.shop.findUnique({ where: { refCode: code } })
    if (!existing) return code
  }
  throw new Error('Failed to generate unique ref code after max retries')
}

/** Prisma's unique-constraint code. */
const UNIQUE_VIOLATION = 'P2002'

function isRefCodeCollision(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const e = error as { code?: unknown; meta?: { target?: unknown } }
  if (e.code !== UNIQUE_VIOLATION) return false
  const target = e.meta?.target
  return Array.isArray(target) ? target.includes('refCode') : target === 'refCode'
}

/**
 * Runs `create` with a fresh ref code, retrying if two concurrent sign-ups pick
 * the same one between the availability check and the insert.
 */
export async function createShopWithRefCode<T>(
  create: (refCode: string) => Promise<T>,
  attempts = 3,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const refCode = await generateRefCode()
    try {
      return await create(refCode)
    } catch (error) {
      if (attempt >= attempts || !isRefCodeCollision(error)) throw error
    }
  }
}
