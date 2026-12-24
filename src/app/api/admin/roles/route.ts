import { NextRequest } from 'next/server'
import { businessResponse } from '@/features/shared/http'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { createRole, listRolesForAccess, requireApiPermission } from '@/features/rbac/rbac.service'

export async function GET() {
  try {
    const authResult = await requireApiPermission([PERMISSIONS.ROLES_VIEW, PERMISSIONS.USERS_VIEW, PERMISSIONS.USERS_MANAGE])
    if (!authResult.ok) return authResult.response
    const roles = await listRolesForAccess(authResult.access)
    return Response.json(roles)
  } catch (error) {
    return businessResponse(error)
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await requireApiPermission(PERMISSIONS.ROLES_MANAGE)
    if (!authResult.ok) return authResult.response
    const body = await req.json().catch(() => null)
    if (!body) return Response.json({ error: 'ข้อมูลคำขอไม่ถูกต้อง' }, { status: 400 })
    const role = await createRole(body, authResult.access)
    return Response.json(role, { status: 201 })
  } catch (error) {
    return businessResponse(error)
  }
}
