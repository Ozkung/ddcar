'use server'

import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { PERMISSIONS, hasPermission } from '@/features/rbac/permissions'
import { getLiveAccessByUserId } from '@/features/rbac/rbac.service'
import { encryptLineSecret } from './crypto'

export type LineOaSettingsInput = {
  name: string
  basicId: string
  liffId: string
  channelId: string
  channelSecret?: string
  clearChannelSecret?: boolean
  accessToken?: string
  clearAccessToken?: boolean
  jobNotifications: boolean
  pointsNotifications: boolean
}

export type LineOaSettingsInitial = {
  name: string
  basicId: string
  liffId: string
  channelId: string
  hasChannelSecret: boolean
  hasAccessToken: boolean
  jobNotifications: boolean
  pointsNotifications: boolean
}

export async function saveLineOaSettings(input: LineOaSettingsInput) {
  const session = await auth()
  const access = session?.user?.id ? await getLiveAccessByUserId(session.user.id) : null
  if (!access || !hasPermission(access, PERMISSIONS.SETTINGS_LINE_OA)) {
    return { ok: false, error: 'ไม่มีสิทธิ์แก้ไขการตั้งค่า' }
  }

  const name = (input.name ?? '').trim()
  const basicId = (input.basicId ?? '').trim()
  const liffId = (input.liffId ?? '').trim()
  const channelId = (input.channelId ?? '').trim()
  const channelSecret = (input.channelSecret ?? '').trim()
  const accessToken = (input.accessToken ?? '').trim()

  if (name.length > 100 || basicId.length > 100) {
    return { ok: false, error: 'ชื่อ LINE OA หรือ Basic ID ยาวเกิน 100 ตัวอักษร' }
  }
  if (liffId.length > 100 || channelId.length > 100) {
    return { ok: false, error: 'LIFF ID หรือ Channel ID ยาวเกิน 100 ตัวอักษร' }
  }
  if (channelSecret.length > 200) {
    return { ok: false, error: 'Channel Secret ยาวเกิน 200 ตัวอักษร' }
  }
  if (accessToken.length > 1000) {
    return { ok: false, error: 'Access Token ยาวเกิน 1,000 ตัวอักษร' }
  }

  try {
    const data: Record<string, string | boolean | null> = {
      lineOaName: name || null,
      lineOaBasicId: basicId || null,
      lineLiffId: liffId || null,
      lineChannelId: channelId || null,
      lineJobNotifications: Boolean(input.jobNotifications),
      linePointsNotifications: Boolean(input.pointsNotifications),
    }

    if (input.clearChannelSecret) {
      data.lineChannelSecret = null
    } else if (channelSecret) {
      data.lineChannelSecret = encryptLineSecret(channelSecret)
    }

    if (input.clearAccessToken) {
      data.lineAccessToken = null
    } else if (accessToken) {
      data.lineAccessToken = encryptLineSecret(accessToken)
    }

    const updated = await prisma.shop.update({
      where: { id: access.shopId },
      data,
      select: {
        lineChannelSecret: true,
        lineAccessToken: true,
      },
    })

    return {
      ok: true,
      hasChannelSecret: Boolean(updated.lineChannelSecret),
      hasAccessToken: Boolean(updated.lineAccessToken),
    }
  } catch (err) {
    console.error('[saveLineOaSettings]', err)
    return { ok: false, error: 'บันทึกไม่สำเร็จ กรุณาลองใหม่' }
  }
}
