import {
  CLOSED_JOB_EDITABLE_FIELDS,
  CLOSED_JOB_FULL_EDITABLE_FIELDS,
  JOB_STATUS,
  JOB_STATUSES,
  REVERT_TARGETS,
  canRevert,
  closedJobViolations,
  isClosedStatus,
} from '../job-status'

const OPEN = [JOB_STATUS.approved, JOB_STATUS.inProgress, JOB_STATUS.completed, JOB_STATUS.transferred]
const CLOSED = [JOB_STATUS.delivered, JOB_STATUS.cancelled]

describe('isClosedStatus', () => {
  it.each(CLOSED)('treats %s as closed', s => expect(isClosedStatus(s)).toBe(true))
  it.each(OPEN)('treats %s as open', s => expect(isClosedStatus(s)).toBe(false))
  it('is false for anything that is not a status', () => {
    expect(isClosedStatus('')).toBe(false)
    expect(isClosedStatus('delivered')).toBe(false)
  })
})

describe('CLOSED_JOB_EDITABLE_FIELDS', () => {
  it('is exactly the descriptive fields', () => {
    expect([...CLOSED_JOB_EDITABLE_FIELDS].sort()).toEqual(
      ['cause', 'customerName', 'licensePlate', 'notes', 'odometer', 'phone', 'symptoms'].sort(),
    )
  })

  it.each([
    'totalPrice', 'status', 'parts', 'date', 'time', 'assignedTo', 'memberId', 'vehicleId', 'vin', 'partsConsumed',
  ])('never includes %s', field => {
    expect(CLOSED_JOB_EDITABLE_FIELDS as readonly string[]).not.toContain(field)
  })
})

describe('closedJobViolations', () => {
  it('accepts an input made only of editable fields', () => {
    expect(closedJobViolations({ customerName: 'สมชาย', phone: '0812345678', notes: null })).toEqual([])
  })

  it('names every forbidden key that carries a value', () => {
    expect(closedJobViolations({ customerName: 'x', totalPrice: 5, status: JOB_STATUS.completed, parts: [] }).sort())
      .toEqual(['parts', 'status', 'totalPrice'])
  })

  it('ignores keys that are present but undefined', () => {
    // The edit form posts the whole shape; undefined means "not touched".
    expect(closedJobViolations({ customerName: 'x', totalPrice: undefined, status: undefined })).toEqual([])
  })

  it('treats null as a value, since it would clear the column', () => {
    expect(closedJobViolations({ assignedTo: null })).toEqual(['assignedTo'])
  })

  describe('with the full grant', () => {
    it('opens price, schedule, technician, status and the revert reason', () => {
      const input = { totalPrice: 5, date: '2030-01-02', time: '09:00', assignedTo: null, status: JOB_STATUS.completed, revertReason: 'x' }
      expect(closedJobViolations(input, { full: true })).toEqual([])
    })

    it('still refuses parts, member and vehicle', () => {
      const input = { parts: [], memberId: 'm', vehicleId: 'v', vin: 'x', partsConsumed: true }
      expect(closedJobViolations(input, { full: true }).sort()).toEqual(['memberId', 'parts', 'partsConsumed', 'vehicleId', 'vin'])
    })

    it('is a superset of the text-only list', () => {
      for (const field of CLOSED_JOB_EDITABLE_FIELDS) {
        expect(CLOSED_JOB_FULL_EDITABLE_FIELDS as readonly string[]).toContain(field)
      }
    })
  })
})

describe('REVERT_TARGETS and canRevert', () => {
  it('only offers open, non-transfer states', () => {
    expect([...REVERT_TARGETS].sort()).toEqual(
      [JOB_STATUS.approved, JOB_STATUS.inProgress, JOB_STATUS.completed].sort(),
    )
    for (const s of [...CLOSED, JOB_STATUS.transferred]) {
      expect(REVERT_TARGETS).not.toContain(s)
    }
  })

  it.each(CLOSED)('lets %s go back to any revert target', from => {
    for (const to of REVERT_TARGETS) expect(canRevert(from, to)).toBe(true)
  })

  it.each(OPEN)('refuses to "revert" an open job (%s)', from => {
    for (const to of JOB_STATUSES) expect(canRevert(from, to)).toBe(false)
  })

  it('refuses closed → closed and closed → transferred', () => {
    for (const from of CLOSED) {
      for (const to of [...CLOSED, JOB_STATUS.transferred]) expect(canRevert(from, to)).toBe(false)
    }
  })

  it('refuses a target that is not a status at all', () => {
    expect(canRevert(JOB_STATUS.delivered, 'completed')).toBe(false)
    expect(canRevert(JOB_STATUS.delivered, '')).toBe(false)
  })
})
