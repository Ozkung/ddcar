import { canTransition, isJobStatus, JOB_STATUS, JOB_STATUSES, stockActionFor } from '@/features/jobs/job-status'

describe('job-status', () => {
  it('recognizes valid statuses', () => {
    for (const s of JOB_STATUSES) expect(isJobStatus(s)).toBe(true)
    expect(isJobStatus('unknown')).toBe(false)
    expect(isJobStatus(null)).toBe(false)
  })

  it('allows valid forward transitions and self-transition', () => {
    expect(canTransition(JOB_STATUS.approved, JOB_STATUS.inProgress)).toBe(true)
    expect(canTransition(JOB_STATUS.approved, JOB_STATUS.completed)).toBe(true)
    expect(canTransition(JOB_STATUS.approved, JOB_STATUS.delivered)).toBe(true)
    expect(canTransition(JOB_STATUS.approved, JOB_STATUS.cancelled)).toBe(true)
    expect(canTransition(JOB_STATUS.inProgress, JOB_STATUS.completed)).toBe(true)
    expect(canTransition(JOB_STATUS.completed, JOB_STATUS.delivered)).toBe(true)
    expect(canTransition(JOB_STATUS.transferred, JOB_STATUS.inProgress)).toBe(true)
    expect(canTransition(JOB_STATUS.approved, JOB_STATUS.approved)).toBe(true)
  })

  it('rejects invalid transitions and terminal states', () => {
    expect(canTransition(JOB_STATUS.inProgress, JOB_STATUS.approved)).toBe(false)
    expect(canTransition(JOB_STATUS.delivered, JOB_STATUS.inProgress)).toBe(false)
    expect(canTransition(JOB_STATUS.cancelled, JOB_STATUS.completed)).toBe(false)
    expect(canTransition(JOB_STATUS.completed, JOB_STATUS.inProgress)).toBe(false)
    expect(canTransition('bad', JOB_STATUS.approved)).toBe(false)
  })

  it('computes stock action for job/stock state', () => {
    expect(stockActionFor(JOB_STATUS.inProgress, 'none')).toBe('reserve')
    expect(stockActionFor(JOB_STATUS.completed, 'none')).toBe('reserve')
    expect(stockActionFor(JOB_STATUS.delivered, 'reserved')).toBe('deduct')
    expect(stockActionFor(JOB_STATUS.cancelled, 'reserved')).toBe('release')
    expect(stockActionFor(JOB_STATUS.approved, 'none')).toBeNull()
    expect(stockActionFor(JOB_STATUS.delivered, 'deducted')).toBeNull()
    expect(stockActionFor(JOB_STATUS.cancelled, 'none')).toBeNull()
  })
})
