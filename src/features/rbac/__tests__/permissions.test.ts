import {
  ALL_PERMISSION_CODES,
  PERMISSIONS,
  SYSTEM_ROLE_CODES,
  hasAnyPermission,
  hasPermission,
  isSuperAdmin,
  normalizeRoleCode,
} from '../permissions'

describe('rbac permissions helpers', () => {
  it('grants every permission to SUPER_ADMIN regardless of array contents', () => {
    const admin = { roleCode: SYSTEM_ROLE_CODES.SUPER_ADMIN, permissions: [] }
    expect(isSuperAdmin(admin)).toBe(true)
    for (const code of ALL_PERMISSION_CODES) {
      expect(hasPermission(admin, code)).toBe(true)
    }
    expect(hasAnyPermission(admin, [PERMISSIONS.USERS_MANAGE])).toBe(true)
  })

  it('checks explicit permissions for non-super-admin roles', () => {
    const cashier = { roleCode: 'CASHIER', permissions: [PERMISSIONS.JOBS_VIEW, PERMISSIONS.MEMBERS_VIEW] }
    expect(isSuperAdmin(cashier)).toBe(false)
    expect(hasPermission(cashier, PERMISSIONS.JOBS_VIEW)).toBe(true)
    expect(hasPermission(cashier, PERMISSIONS.STOCK_MANAGE)).toBe(false)
    expect(hasAnyPermission(cashier, [PERMISSIONS.STOCK_MANAGE, PERMISSIONS.MEMBERS_VIEW])).toBe(true)
    expect(hasAnyPermission(cashier, [PERMISSIONS.STOCK_MANAGE, PERMISSIONS.USERS_MANAGE])).toBe(false)
  })

  it('handles null/undefined subjects safely', () => {
    expect(hasPermission(null, PERMISSIONS.JOBS_VIEW)).toBe(false)
    expect(hasAnyPermission(undefined, [PERMISSIONS.JOBS_VIEW])).toBe(false)
    expect(isSuperAdmin(undefined)).toBe(false)
  })

  it('normalizes role codes safely', () => {
    expect(normalizeRoleCode('  cashier desk-1! ')).toBe('CASHIER_DESK_1')
    expect(normalizeRoleCode('___lead_tech___')).toBe('LEAD_TECH')
    expect(normalizeRoleCode('ช่างสี')).toBe('')
  })
})
