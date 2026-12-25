import { canSetStatus, isClosedStatus, isJobStatus, JOB_STATUS, JOB_STATUSES, SELECTABLE_STATUSES, stockStateFor } from '@/features/jobs/job-status'

describe('job-status', () => {
  it('recognizes valid statuses', () => {
    for (const s of JOB_STATUSES) expect(isJobStatus(s)).toBe(true)
    expect(isJobStatus('unknown')).toBe(false)
    expect(isJobStatus(null)).toBe(false)
  })

  it('lets any status be set from any other, forwards or backwards', () => {
    for (const from of JOB_STATUSES) {
      for (const to of SELECTABLE_STATUSES) {
        expect(canSetStatus(from, to)).toBe(true)
      }
    }
  })

  it('reserves "ถ่ายงานออก" for the transfer flow', () => {
    for (const from of SELECTABLE_STATUSES) {
      expect(canSetStatus(from, JOB_STATUS.transferred)).toBe(false)
    }
    // A job already transferred may stay transferred (the edit form posts the current status).
    expect(canSetStatus(JOB_STATUS.transferred, JOB_STATUS.transferred)).toBe(true)
  })

  it('rejects values that are not statuses', () => {
    expect(canSetStatus('bad', JOB_STATUS.approved)).toBe(false)
    expect(canSetStatus(JOB_STATUS.approved, 'bad')).toBe(false)
  })

  it('maps each status to the stock it holds', () => {
    expect(stockStateFor(JOB_STATUS.approved)).toBe('none')
    expect(stockStateFor(JOB_STATUS.inProgress)).toBe('reserved')
    expect(stockStateFor(JOB_STATUS.completed)).toBe('reserved')
    expect(stockStateFor(JOB_STATUS.delivered)).toBe('deducted')
    expect(stockStateFor(JOB_STATUS.cancelled)).toBe('none')
    expect(stockStateFor(JOB_STATUS.transferred)).toBe('none')
  })

  it('treats delivered and cancelled as closed', () => {
    expect(isClosedStatus(JOB_STATUS.delivered)).toBe(true)
    expect(isClosedStatus(JOB_STATUS.cancelled)).toBe(true)
    expect(isClosedStatus(JOB_STATUS.completed)).toBe(false)
  })
})
