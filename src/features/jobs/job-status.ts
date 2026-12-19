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

export function stockActionFor(status: string, stock: string): 'reserve' | 'deduct' | 'release' | null {
  if ((status === JOB_STATUS.inProgress || status === JOB_STATUS.completed) && stock === 'none') return 'reserve'
  if (status === JOB_STATUS.delivered && stock === 'reserved') return 'deduct'
  if (status === JOB_STATUS.cancelled && stock === 'reserved') return 'release'
  return null
}
