import { hasPermission, PERMISSIONS } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'
import { CrmCustomersTable } from '@/features/crm/components/CrmCustomersTable'

export default async function CrmCustomersPage() {
  const access = await requirePagePermission([PERMISSIONS.CRM_CUSTOMERS_VIEW, PERMISSIONS.MEMBERS_VIEW])
  return <CrmCustomersTable canManage={hasPermission(access, PERMISSIONS.CRM_CUSTOMERS_MANAGE)} />
}
