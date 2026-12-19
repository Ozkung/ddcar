import { prisma } from '@/lib/prisma'
import LineOaSettingsForm from '@/features/line-oa/components/LineOaSettingsForm'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'

export default async function LineOaSettingsPage() {
  const access = await requirePagePermission(PERMISSIONS.SETTINGS_LINE_OA)
  const shop = await prisma.shop.findUniqueOrThrow({
    where: { id: access.shopId },
    select: {
      lineOaName: true,
      lineOaBasicId: true,
      lineLiffId: true,
      lineChannelId: true,
      lineChannelSecret: true,
      lineAccessToken: true,
      lineJobNotifications: true,
      linePointsNotifications: true,
    },
  })
  return (
    <LineOaSettingsForm
      initial={{
        name: shop.lineOaName ?? '',
        basicId: shop.lineOaBasicId ?? '',
        liffId: shop.lineLiffId ?? '',
        channelId: shop.lineChannelId ?? '',
        hasChannelSecret: Boolean(shop.lineChannelSecret),
        hasAccessToken: Boolean(shop.lineAccessToken),
        jobNotifications: shop.lineJobNotifications,
        pointsNotifications: shop.linePointsNotifications,
      }}
    />
  )
}
