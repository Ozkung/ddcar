import { JOB_STATUS } from '@/features/jobs/job-status'

export type JobPartRow = {
  stockItemId: string
  quantity: number
  stockItem: { name: string; unit: string }
}

/** One row of GET /api/jobs. */
export type JobRow = {
  id: string
  jobNo: string
  date: string
  time: string
  customerName: string
  phone: string
  licensePlate: string
  symptoms: string[]
  totalPrice: number
  status: string
  stockStatus: string
  memberId: string | null
  assignedTo: string | null
  jobParts: JobPartRow[]
  transfer?: { status: string; toShop?: { name: string }; fromShop?: { name: string } } | null
}

export type StatusActivity = {
  id: string
  createdAt: string
  body: string | null
  actorName: string
  meta: { kind?: string; from?: string; to?: string; fromPrice?: number; toPrice?: number } | null
}

/** GET /api/jobs/[id]: the row plus what the drawer shows. */
export type JobDetail = JobRow & {
  notes: string | null
  cause: string
  odometer: number
  activities: StatusActivity[]
}

export const STATUS_COLORS: Record<string, string> = {
  [JOB_STATUS.approved]:    'blue',
  [JOB_STATUS.inProgress]:  'processing',
  [JOB_STATUS.completed]:   'orange',
  [JOB_STATUS.delivered]:   'green',
  [JOB_STATUS.cancelled]:   'red',
  [JOB_STATUS.transferred]: 'purple',
}

/** The normal path a job walks, in order; used for the stepper. */
export const STAGES: readonly string[] = [
  JOB_STATUS.approved, JOB_STATUS.inProgress, JOB_STATUS.completed, JOB_STATUS.delivered,
]

/** The single forward move most jobs take next; null when nothing follows. */
export function nextStatusOf(status: string): string | null {
  switch (status) {
    case JOB_STATUS.approved:    return JOB_STATUS.inProgress
    case JOB_STATUS.inProgress:  return JOB_STATUS.completed
    case JOB_STATUS.completed:   return JOB_STATUS.delivered
    case JOB_STATUS.transferred: return JOB_STATUS.inProgress
    default: return null
  }
}

/** Hint shown before a status is applied; the service does the rest. */
export function statusEffect(from: string, to: string, hasParts: boolean): string | null {
  if (to === JOB_STATUS.delivered) return `ตัดอะไหล่จากคลัง${hasParts ? '' : ' (ไม่มีอะไหล่ในใบนี้)'} และให้แต้มสมาชิกตามราคาสุทธิ`
  if (from === JOB_STATUS.delivered) return 'คืนอะไหล่ที่ตัดไปเข้าคลัง และถอนแต้มที่ให้สมาชิกไปแล้ว'
  if (to === JOB_STATUS.cancelled) return hasParts ? 'ปล่อยอะไหล่ที่จองไว้กลับเข้าคลัง' : null
  return null
}
