import { ALL_PERMISSION_CODES, hasAnyPermission, hasPermission, isSuperAdmin, normalizeRoleCode, PERMISSIONS, SYSTEM_ROLE_CODES } from '@/features/rbac/permissions'

describe('rbac permissions', () => {
  it('super admin has all permissions', () => {
    const s = { roleCode: SYSTEM_ROLE_CODES.SUPER_ADMIN, permissions: [] as string[] }
    expect(isSuperAdmin(s)).toBe(true)
    for (const c of ALL_PERMISSION_CODES) expect(hasPermission(s, c)).toBe(true)
    expect(hasAnyPermission(s, [PERMISSIONS.USERS_MANAGE])).toBe(true)
  })

  it('normal role checks explicit permissions only', () => {
    const u = { roleCode: 'CASHIER', permissions: [PERMISSIONS.JOBS_VIEW, PERMISSIONS.MEMBERS_VIEW] }
    expect(isSuperAdmin(u)).toBe(false)
    expect(hasPermission(u, PERMISSIONS.JOBS_VIEW)).toBe(true)
    expect(hasPermission(u, PERMISSIONS.STOCK_MANAGE)).toBe(false)
    expect(hasAnyPermission(u, [PERMISSIONS.STOCK_MANAGE, PERMISSIONS.MEMBERS_VIEW])).toBe(true)
    expect(hasAnyPermission(u, [PERMISSIONS.STOCK_MANAGE, PERMISSIONS.USERS_MANAGE])).toBe(false)
  })

  it('null/undefined subject denied', () => {
    expect(hasPermission(null, PERMISSIONS.JOBS_VIEW)).toBe(false)
    expect(hasAnyPermission(undefined, [PERMISSIONS.JOBS_VIEW])).toBe(false)
    expect(isSuperAdmin(undefined)).toBe(false)
  })

  it('normalizeRoleCode sanitizes input', () => {
    expect(normalizeRoleCode('  cashier desk-1! ')).toBe('CASHIER_DESK_1')
    expect(normalizeRoleCode('___lead_tech___')).toBe('LEAD_TECH')
    expect(normalizeRoleCode('')).toBe('')
  })
})
