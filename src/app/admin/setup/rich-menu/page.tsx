import { prisma } from '@/lib/prisma'
import RichMenuManager from '@/features/line-oa/components/RichMenuManager'
import { listRichMenus } from '@/features/line-oa/rich-menu.actions'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'

export default async function RichMenuPage() {
  const access = await requirePagePermission(PERMISSIONS.SETTINGS_LINE_OA)
  const [menus, shop] = await Promise.all([
    listRichMenus(),
    prisma.shop.findUniqueOrThrow({
      where: { id: access.shopId },
      select: { lineAccessToken: true },
    }),
  ])
  return <RichMenuManager initial={menus} hasAccessToken={Boolean(shop.lineAccessToken)} />
}
