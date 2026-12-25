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

export function isJobStatus(value: unknown): value is JobStatus {
  return typeof value === 'string' && (JOB_STATUSES as string[]).includes(value)
}

/**
 * A job's status is whatever the shop says it is, forwards or backwards; the
 * service brings stock and points into line with it. The one state nobody sets
 * by hand is "ถ่ายงานออก": only accepting a transfer puts a job there.
 */
export function canSetStatus(from: string, to: string): boolean {
  return isJobStatus(from) && isJobStatus(to) && (to !== JOB_STATUS.transferred || from === JOB_STATUS.transferred)
}

/** Delivered and cancelled: the job is finished as far as the customer is concerned. */
export function isClosedStatus(status: string): boolean {
  return status === JOB_STATUS.delivered || status === JOB_STATUS.cancelled
}

/** Statuses a user may pick directly. */
export const SELECTABLE_STATUSES: readonly JobStatus[] = JOB_STATUSES.filter(s => s !== JOB_STATUS.transferred)

/**
 * What a status holds against the shop's stock: work in progress keeps the
 * parts reserved, a delivery has consumed them, anything else holds nothing.
 */
export function stockStateFor(status: string): JobStockStatus {
  if (status === JOB_STATUS.inProgress || status === JOB_STATUS.completed) return 'reserved'
  if (status === JOB_STATUS.delivered) return 'deducted'
  return 'none'
}
