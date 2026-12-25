export const JOB_STATUS = {
  approved: 'ลูกค้าอนุมัติซ่อมแล้ว',
  inProgress: 'อยู่ระหว่างดำเนินการ',
  completed: 'ซ่อมเสร็จเรียบร้อยแล้ว',
  delivered: 'ส่งมอบและเก็บเงินแล้ว',
  cancelled: 'ยกเลิกรายการแล้ว',
  transferred: 'ถ่ายงานออก',
} as const

export type JobStatus = typeof JOB_STATUS[keyof typeof JOB_STATUS]
export const JOB_STATUSES = Object.values(JOB_STATUS)
export const STOCK_STATUSES = ['none', 'reserved', 'deducted'] as const
export type JobStockStatus = typeof STOCK_STATUSES[number]

const transitions: Record<JobStatus, readonly JobStatus[]> = {
  [JOB_STATUS.approved]: [JOB_STATUS.inProgress, JOB_STATUS.completed, JOB_STATUS.delivered, JOB_STATUS.cancelled],
  [JOB_STATUS.inProgress]: [JOB_STATUS.completed, JOB_STATUS.delivered, JOB_STATUS.cancelled],
  [JOB_STATUS.completed]: [JOB_STATUS.delivered, JOB_STATUS.cancelled],
  [JOB_STATUS.delivered]: [],
  [JOB_STATUS.cancelled]: [],
  [JOB_STATUS.transferred]: [JOB_STATUS.inProgress, JOB_STATUS.completed, JOB_STATUS.delivered, JOB_STATUS.cancelled],
}

export function isJobStatus(value: unknown): value is JobStatus {
  return typeof value === 'string' && (JOB_STATUSES as string[]).includes(value)
}

export function canTransition(from: string, to: string): boolean {
  return isJobStatus(from) && isJobStatus(to) && (from === to || transitions[from].includes(to))
}

/** Delivered and cancelled: nothing can follow, and money, stock and points are settled. */
export function isClosedStatus(status: string): boolean {
  return status === JOB_STATUS.delivered || status === JOB_STATUS.cancelled
}

/**
 * The only fields a closed job may still change. Everything here is
 * descriptive text or a recorded reading; nothing moves money, stock, points,
 * the lifecycle, the reporting period or who gets credit for the work.
 */
export const CLOSED_JOB_EDITABLE_FIELDS = [
  'customerName', 'phone', 'licensePlate', 'odometer', 'symptoms', 'notes', 'cause',
] as const

/**
 * Where a closed job may be sent back to. Never "ถ่ายงานออก" (only a transfer
 * sets it) and never another closed state.
 */
export const REVERT_TARGETS: readonly JobStatus[] = [
  JOB_STATUS.approved, JOB_STATUS.inProgress, JOB_STATUS.completed,
]

export function canRevert(from: string, to: string): boolean {
  return isClosedStatus(from) && isJobStatus(to) && REVERT_TARGETS.includes(to)
}

/**
 * What jobs.edit_closed_full adds on top: the schedule, the technician, the
 * price (points are re-levelled) and the status (a revert, hence the reason).
 * Still never the parts, the member or the vehicle: parts are settled against
 * stock, and the other two decide whose points and whose history this is.
 */
export const CLOSED_JOB_FULL_EDITABLE_FIELDS = [
  ...CLOSED_JOB_EDITABLE_FIELDS, 'date', 'time', 'assignedTo', 'totalPrice', 'status', 'revertReason',
] as const

/** Keys present in `input` that a closed job must not accept. */
export function closedJobViolations(input: Record<string, unknown>, options: { full?: boolean } = {}): string[] {
  const allowed = new Set<string>(options.full ? CLOSED_JOB_FULL_EDITABLE_FIELDS : CLOSED_JOB_EDITABLE_FIELDS)
  return Object.keys(input).filter(key => input[key] !== undefined && !allowed.has(key))
}

export function stockActionFor(status: string, stock: string): 'reserve' | 'deduct' | 'release' | null {
  if ((status === JOB_STATUS.inProgress || status === JOB_STATUS.completed) && stock === 'none') return 'reserve'
  if (status === JOB_STATUS.delivered && stock === 'reserved') return 'deduct'
  if (status === JOB_STATUS.cancelled && stock === 'reserved') return 'release'
  return null
}
