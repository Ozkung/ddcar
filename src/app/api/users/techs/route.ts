import { prisma } from '@/lib/prisma'
import { PERMISSIONS } from '@/features/rbac/permissions'
import { requireApiPermission } from '@/features/rbac/rbac.service'

export async function GET() {
  try {
    // Only callers who can actually put a job on a tech need the roster.
    const authResult = await requireApiPermission([
      PERMISSIONS.JOBS_CREATE,
      PERMISSIONS.JOBS_EDIT_OWN,
      PERMISSIONS.JOBS_EDIT_ANY,
    ])
    if (!authResult.ok) return authResult.response

    const techs = await prisma.user.findMany({
      where: {
        shopId: authResult.access.shopId,
        isActive: true,
        role: {
          permissions: {
            some: { permission: { code: PERMISSIONS.JOBS_ASSIGNABLE } },
          },
        },
      },
      select: {
        id: true,
        name: true,
        role: { select: { code: true, name: true } },
      },
      orderBy: { name: 'asc' },
    })

    return Response.json(techs.map(t => ({ id: t.id, name: t.name, role: t.role.name, roleCode: t.role.code })))
  } catch (err) {
    console.error('[GET /api/users/techs]', err)
    return Response.json({ error: 'เกิดข้อผิดพลาดในระบบ' }, { status: 500 })
  }
}
