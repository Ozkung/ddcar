import { businessResponse } from '@/features/shared/http'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { listPermissions, requireApiPermission } from '@/features/rbac/rbac.service'

export async function GET() {
  try {
    const authResult = await requireApiPermission([PERMISSIONS.ROLES_VIEW, PERMISSIONS.ROLES_MANAGE])
    if (!authResult.ok) return authResult.response
    const permissions = await listPermissions()
    return Response.json(permissions)
  } catch (error) {
    return businessResponse(error)
  }
}
