import { NextRequest } from 'next/server'
import { businessResponse } from '@/features/shared/http'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { deleteRole, requireApiPermission, updateRole } from '@/features/rbac/rbac.service'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.ROLES_MANAGE)
    if (!authResult.ok) return authResult.response
    const body = await req.json().catch(() => null)
    if (!body) return Response.json({ error: 'Invalid request body' }, { status: 400 })
    const updated = await updateRole(id, body, authResult.access)
    return Response.json(updated)
  } catch (error) {
    return businessResponse(error)
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  try {
    const authResult = await requireApiPermission(PERMISSIONS.ROLES_MANAGE)
    if (!authResult.ok) return authResult.response
    await deleteRole(id, authResult.access)
    return Response.json({ ok: true })
  } catch (error) {
    return businessResponse(error)
  }
}
