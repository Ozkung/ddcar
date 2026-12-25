import { normalizeVin } from '@/lib/normalize'

describe('normalizeVin shape check', () => {
  it('accepts a full 17-character VIN', () => {
    expect(normalizeVin('1hgcm82633a004352')).toBe('1HGCM82633A004352')
  })

  it('strips spaces and dashes before checking', () => {
    expect(normalizeVin(' mr0-fz22g-700 123456 ')).toBe('MR0FZ22G700123456')
  })

  it('rejects free text that used to satisfy the readiness gate', () => {
    for (const bad of ['X', 'AB', '12345', 'ไม่มี', 'n/a', '-']) {
      expect(normalizeVin(bad)).toBeNull()
    }
  })

  it('rejects the characters a VIN never uses', () => {
    expect(normalizeVin('ABCDIFGH')).toBeNull()
    expect(normalizeVin('ABCDOFGH')).toBeNull()
    expect(normalizeVin('ABCDQFGH')).toBeNull()
  })

  it('rejects anything longer than 17 characters', () => {
    expect(normalizeVin('A'.repeat(18))).toBeNull()
  })

  it('still rejects placeholder vehicle keys', () => {
    expect(normalizeVin('P0000001')).toBeNull()
  })
})
