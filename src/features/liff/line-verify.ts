import { prisma } from '@/lib/prisma'
import { BusinessError } from '@/features/shared/transactions'

const VERIFY_ENDPOINT = 'https://api.line.me/oauth2/v2.1/verify'

export type VerifiedLineUser = {
  lineUserId: string
  displayName: string | null
  email: string | null
}

/**
 * Verifies a LIFF ID token against LINE's own endpoint and returns the LINE
 * user id that LINE itself vouches for.
 *
 * Never trust `liff.getProfile().userId` from the browser: it is plain client
 * state and can be swapped for any other customer's id, which would hand the
 * caller that customer's member record.
 */
export async function verifyLineIdToken(idToken: string, shopId: string): Promise<VerifiedLineUser> {
  const token = idToken?.trim()
  if (!token) throw new BusinessError('ไม่พบ LINE ID token กรุณาเปิดหน้านี้ผ่านแอป LINE', 401)

  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { lineChannelId: true },
  })
  const channelId = shop?.lineChannelId?.trim()
  if (!channelId) {
    throw new BusinessError('ร้านนี้ยังไม่ได้ตั้งค่า LINE Channel ID กรุณาติดต่อร้าน', 503)
  }

  let res: Response
  try {
    res = await fetch(VERIFY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ id_token: token, client_id: channelId }),
      cache: 'no-store',
    })
  } catch {
    throw new BusinessError('ติดต่อ LINE ไม่สำเร็จ กรุณาลองใหม่', 503)
  }

  if (!res.ok) throw new BusinessError('LINE ID token ไม่ถูกต้องหรือหมดอายุ', 401)

  const payload = await res.json() as {
    sub?: string
    aud?: string
    exp?: number
    name?: string
    email?: string
  }

  // LINE already validates signature, aud and exp; re-check the two that bind
  // this token to *this* shop and to a live session.
  if (!payload.sub) throw new BusinessError('LINE ID token ไม่สมบูรณ์', 401)
  if (payload.aud !== channelId) throw new BusinessError('LINE ID token ไม่ตรงกับร้านนี้', 401)
  if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) {
    throw new BusinessError('LINE ID token หมดอายุ กรุณาลองใหม่', 401)
  }

  return {
    lineUserId: payload.sub,
    displayName: payload.name?.trim() || null,
    email: payload.email?.trim().toLowerCase() || null,
  }
}
