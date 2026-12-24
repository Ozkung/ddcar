import { hasAnyPermission, hasPermission, PERMISSIONS } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'
import { Customer360 } from '@/features/crm/components/Customer360'

export default async function CrmCustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const access = await requirePagePermission([PERMISSIONS.CRM_CUSTOMERS_VIEW, PERMISSIONS.MEMBERS_VIEW])
  const canManage = hasAnyPermission(access, [
    PERMISSIONS.CRM_CUSTOMERS_MANAGE,
    PERMISSIONS.CRM_VEHICLES_MANAGE,
    PERMISSIONS.CRM_SALES_MANAGE,
    PERMISSIONS.CRM_QUOTATIONS_MANAGE,
  ])
  return <Customer360 memberId={id} canManage={canManage} canManagePoints={hasPermission(access, PERMISSIONS.MEMBERS_MANAGE_POINTS)} />
}
