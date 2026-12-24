import ShopVehicleRegistration from '@/features/liff/components/ShopVehicleRegistration'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requirePagePermission } from '@/features/rbac/rbac.service'

export default async function ShopVehicleRegistrationPage() {
  // This page searches customers by phone and writes vehicles against them.
  await requirePagePermission([PERMISSIONS.CRM_CUSTOMERS_MANAGE, PERMISSIONS.CRM_VEHICLES_MANAGE])
  return <ShopVehicleRegistration />
}
