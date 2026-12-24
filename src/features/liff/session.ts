import { createHmac, timingSafeEqual } from 'crypto'
import { BusinessError } from '@/features/shared/transactions'

const VERSION = 'v1'
const TTL_SECONDS = 24 * 60 * 60

export type LiffTokenClaims = {
  registrationId: string
  memberId: string
  lineUserId: string
  shopId: string
  rootShopId: string
}

type StoredClaims = LiffTokenClaims & { exp: number }

function getKey(): Buffer {
  const secret = process.env.AUTH_SECRET
  if (!secret) throw new Error('Missing AUTH_SECRET for signing LIFF session tokens')
  // Namespaced so a LIFF token can never be confused with a NextAuth token even
  // though both are keyed off AUTH_SECRET.
  return createHmac('sha256', secret).update('liff-session').digest()
}

function sign(body: string): string {
  return createHmac('sha256', getKey()).update(body).digest('base64url')
}

/**
 * Issues the signed bearer token a LIFF client uses for follow-up calls.
 *
 * The registration id must never be accepted straight from the client: it is a
 * database id that names a customer but proves nothing about who is calling.
 */
export async function issueLiffToken(claims: LiffTokenClaims): Promise<string> {
  const payload: StoredClaims = { ...claims, exp: Math.floor(Date.now() / 1000) + TTL_SECONDS }
  const body = `${VERSION}.${Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')}`
  return `${body}.${sign(body)}`
}

export async function readLiffToken(token: string): Promise<LiffTokenClaims> {
  const raw = token?.trim()
  if (!raw) throw new BusinessError('กรุณาลงทะเบียนก่อนใช้งาน', 401)

  const parts = raw.split('.')
  if (parts.length !== 3 || parts[0] !== VERSION) throw new BusinessError('เซสชันไม่ถูกต้อง กรุณาลงทะเบียนใหม่', 401)

  const body = `${parts[0]}.${parts[1]}`
  const expected = Buffer.from(sign(body), 'base64url')
  const actual = Buffer.from(parts[2], 'base64url')
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new BusinessError('เซสชันไม่ถูกต้อง กรุณาลงทะเบียนใหม่', 401)
  }

  let payload: Partial<StoredClaims>
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
  } catch {
    throw new BusinessError('เซสชันไม่ถูกต้อง กรุณาลงทะเบียนใหม่', 401)
  }

  const { registrationId, memberId, lineUserId, shopId, rootShopId, exp } = payload
  if (typeof registrationId !== 'string' || !registrationId ||
    typeof memberId !== 'string' || !memberId ||
    typeof lineUserId !== 'string' || !lineUserId ||
    typeof shopId !== 'string' || !shopId ||
    typeof rootShopId !== 'string' || !rootShopId) {
    throw new BusinessError('เซสชันไม่ถูกต้อง กรุณาลงทะเบียนใหม่', 401)
  }
  if (typeof exp !== 'number' || exp * 1000 <= Date.now()) {
    throw new BusinessError('เซสชันหมดอายุ กรุณาเปิดหน้านี้ใหม่อีกครั้ง', 401)
  }

  return { registrationId, memberId, lineUserId, shopId, rootShopId }
}
