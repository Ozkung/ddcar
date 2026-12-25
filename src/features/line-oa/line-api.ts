import { BusinessError } from '@/features/shared/transactions'

/* LINE splits rich-menu traffic across two hosts: the JSON endpoints live on
 * api.line.me, image upload and download on api-data.line.me. */
const API = 'https://api.line.me/v2/bot'
const API_DATA = 'https://api-data.line.me/v2/bot'

async function lineFetch(url: string, token: string, init: RequestInit): Promise<Response> {
  let res: Response
  try {
    res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
      cache: 'no-store',
    })
  } catch {
    throw new BusinessError('ติดต่อ LINE ไม่สำเร็จ กรุณาลองใหม่', 503)
  }
  if (!res.ok) {
    // LINE returns {message, details[]}; surface it so the shop can act on it
    // rather than guessing at a generic failure.
    const body = await res.text().catch(() => '')
    let detail = ''
    try {
      const parsed = JSON.parse(body) as { message?: string; details?: { message?: string; property?: string }[] }
      detail = [parsed.message, ...(parsed.details ?? []).map(d => `${d.property ?? ''} ${d.message ?? ''}`.trim())]
        .filter(Boolean)
        .join(' · ')
    } catch {
      detail = body.slice(0, 300)
    }
    const status = res.status === 401 || res.status === 403 ? 400 : 502
    throw new BusinessError(`LINE ปฏิเสธคำขอ (${res.status})${detail ? `: ${detail}` : ''}`, status)
  }
  return res
}

export async function createRichMenu(token: string, payload: unknown): Promise<string> {
  const res = await lineFetch(`${API}/richmenu`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json() as { richMenuId?: string }
  if (!data.richMenuId) throw new BusinessError('LINE ไม่ได้ส่ง richMenuId กลับมา', 502)
  return data.richMenuId
}

export async function uploadRichMenuImage(
  token: string,
  richMenuId: string,
  image: Buffer,
  contentType: string,
): Promise<void> {
  await lineFetch(`${API_DATA}/richmenu/${richMenuId}/content`, token, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: new Uint8Array(image),
  })
}

/** Makes this menu the default for every user of the channel. */
export async function setDefaultRichMenu(token: string, richMenuId: string): Promise<void> {
  await lineFetch(`${API}/user/all/richmenu/${richMenuId}`, token, { method: 'POST' })
}

export async function clearDefaultRichMenu(token: string): Promise<void> {
  await lineFetch(`${API}/user/all/richmenu`, token, { method: 'DELETE' })
}

export async function deleteRichMenu(token: string, richMenuId: string): Promise<void> {
  await lineFetch(`${API}/richmenu/${richMenuId}`, token, { method: 'DELETE' })
}
