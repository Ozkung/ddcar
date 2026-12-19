export const SYSTEM_ROLE_CODES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  SHOP_ADMIN: 'SHOP_ADMIN',
  LEAD_TECH: 'LEAD_TECH',
  TECH: 'TECH',
} as const

export const PERMISSIONS = {
  JOBS_VIEW: 'jobs.view',
  JOBS_CREATE: 'jobs.create',
  JOBS_EDIT_OWN: 'jobs.edit_own',
  JOBS_EDIT_ANY: 'jobs.edit_any',
  JOBS_TRANSFER: 'jobs.transfer',
  JOBS_INCOMING_VIEW: 'jobs.incoming.view',
  JOBS_INCOMING_MANAGE: 'jobs.incoming.manage',
  JOBS_ASSIGNABLE: 'jobs.assignable',
  ANALYTICS_VIEW: 'analytics.view',
  STOCK_VIEW: 'stock.view',
  STOCK_MANAGE: 'stock.manage',
  MEMBERS_VIEW: 'members.view',
  MEMBERS_MANAGE_POINTS: 'members.manage_points',
  REWARDS_MANAGE: 'rewards.manage',
  SHOPS_MANAGE: 'shops.manage',
  PARTNERS_VIEW: 'partners.view',
  PARTNERS_MANAGE: 'partners.manage',
  USERS_VIEW: 'users.view',
  USERS_MANAGE: 'users.manage',
  ROLES_VIEW: 'roles.view',
  ROLES_MANAGE: 'roles.manage',
  SETTINGS_LINE_OA: 'settings.line_oa',
} as const

export type PermissionCode = typeof PERMISSIONS[keyof typeof PERMISSIONS]

export const ALL_PERMISSION_CODES: readonly PermissionCode[] = Object.values(PERMISSIONS)

export const ADMIN_AREA_PERMISSIONS: readonly PermissionCode[] = [
  PERMISSIONS.USERS_VIEW,
  PERMISSIONS.USERS_MANAGE,
  PERMISSIONS.ROLES_VIEW,
  PERMISSIONS.ROLES_MANAGE,
  PERMISSIONS.MEMBERS_VIEW,
  PERMISSIONS.REWARDS_MANAGE,
  PERMISSIONS.SHOPS_MANAGE,
  PERMISSIONS.PARTNERS_VIEW,
  PERMISSIONS.PARTNERS_MANAGE,
  PERMISSIONS.SETTINGS_LINE_OA,
]

export const ROLE_COLOR_OPTIONS = [
  { value: 'red', label: 'แดง' },
  { value: 'orange', label: 'ส้ม' },
  { value: 'gold', label: 'ทอง' },
  { value: 'green', label: 'เขียว' },
  { value: 'cyan', label: 'ฟ้าอมเขียว' },
  { value: 'blue', label: 'น้ำเงิน' },
  { value: 'geekblue', label: 'น้ำเงินเข้ม' },
  { value: 'purple', label: 'ม่วง' },
  { value: 'magenta', label: 'ชมพูเข้ม' },
  { value: 'default', label: 'เทา' },
] as const

export const ALLOWED_ROLE_COLORS: readonly string[] = ROLE_COLOR_OPTIONS.map(c => c.value)

export interface AccessSubject {
  roleCode: string
  permissions: readonly string[]
}

export function isSuperAdmin(subject: Pick<AccessSubject, 'roleCode'> | null | undefined): boolean {
  return subject?.roleCode === SYSTEM_ROLE_CODES.SUPER_ADMIN
}

export function hasPermission(
  subject: AccessSubject | null | undefined,
  permission: PermissionCode | string,
): boolean {
  if (!subject) return false
  if (isSuperAdmin(subject)) return true
  return subject.permissions.includes(permission)
}

export function hasAnyPermission(
  subject: AccessSubject | null | undefined,
  permissions: readonly (PermissionCode | string)[],
): boolean {
  if (!subject) return false
  if (isSuperAdmin(subject)) return true
  return permissions.some(p => subject.permissions.includes(p))
}

export function normalizeRoleCode(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
}
