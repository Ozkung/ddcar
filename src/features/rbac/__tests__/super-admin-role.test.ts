import {
  ALL_PERMISSION_CODES,
  RESERVED_ROLE_CODES,
  SYSTEM_ROLE_CODES,
  hasPermission,
  isForgedSuperAdminRole,
  isSuperAdminRole,
  normalizeRoleCode,
} from '../permissions'

const GENUINE = { code: SYSTEM_ROLE_CODES.SUPER_ADMIN, isSystem: true, shopId: null }

describe('super admin role identity', () => {
  it('accepts only the seeded global system role', () => {
    expect(isSuperAdminRole(GENUINE)).toBe(true)
    expect(isForgedSuperAdminRole(GENUINE)).toBe(false)
  })

  it.each([
    ['scoped to a shop', { ...GENUINE, shopId: 'shop_1' }],
    ['not marked isSystem', { ...GENUINE, isSystem: false }],
    ['shop-scoped and not system', { code: SYSTEM_ROLE_CODES.SUPER_ADMIN, isSystem: false, shopId: 'shop_1' }],
  ])('rejects a role claiming the code but %s', (_label, role) => {
    expect(isSuperAdminRole(role)).toBe(false)
    expect(isForgedSuperAdminRole(role)).toBe(true)
  })

  it('does not flag ordinary roles as forged', () => {
    for (const role of [
      { code: 'CASHIER', isSystem: false, shopId: 'shop_1' },
      { code: SYSTEM_ROLE_CODES.SHOP_ADMIN, isSystem: true, shopId: null },
      { code: SYSTEM_ROLE_CODES.TECH, isSystem: true, shopId: null },
    ]) {
      expect(isForgedSuperAdminRole(role)).toBe(false)
      expect(isSuperAdminRole(role)).toBe(false)
    }
  })

  it('reserves every system role code', () => {
    for (const code of Object.values(SYSTEM_ROLE_CODES)) {
      expect(RESERVED_ROLE_CODES).toContain(code)
    }
  })

  it('normalises free text onto a reserved code, which is why the guard exists', () => {
    // A shop admin typing "super admin" would otherwise land exactly on the
    // code that hasPermission treats as all-access.
    expect(normalizeRoleCode('super admin')).toBe(SYSTEM_ROLE_CODES.SUPER_ADMIN)
    expect(normalizeRoleCode('  Super-Admin  ')).toBe(SYSTEM_ROLE_CODES.SUPER_ADMIN)
    expect(RESERVED_ROLE_CODES).toContain(normalizeRoleCode('super admin'))
  })

  it('still short-circuits hasPermission on roleCode, so the gate must run earlier', () => {
    // Documents the behaviour the identity check protects: once a subject is
    // built with this roleCode, every permission passes.
    const subject = { roleCode: SYSTEM_ROLE_CODES.SUPER_ADMIN, permissions: [] as string[] }
    for (const code of ALL_PERMISSION_CODES) {
      expect(hasPermission(subject, code)).toBe(true)
    }
  })
})
