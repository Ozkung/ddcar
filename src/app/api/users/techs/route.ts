import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { PERMISSIONS } from '@/features/rbac/permissions'

export async function GET() {
  try {
    const session = await auth()
    if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const techs = await prisma.user.findMany({
      where: {
        shopId: session.user.shopId,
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
    return Response.json({ error: 'Internal server error' }, { status: 500 })
  }
}
