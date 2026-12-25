import { normalizePhone, normalizeEmail, normalizePlate, normalizeVin, isPlaceholderVehicleKey, formatPlaceholderVehicleKey } from '@/lib/normalize'

describe('normalizePhone', () => {
  it('normalizes thai local and +66 formats', () => {
    expect(normalizePhone('081-234-5678')).toBe('0812345678')
    expect(normalizePhone('+66 81 234 5678')).toBe('0812345678')
    expect(normalizePhone('66812345678')).toBe('0812345678')
  })
  it('returns null for empty', () => {
    expect(normalizePhone('')).toBeNull()
    expect(normalizePhone('  ')).toBeNull()
    expect(normalizePhone(null)).toBeNull()
  })
})

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  A@B.COM ')).toBe('a@b.com')
  })
  it('returns null for empty', () => {
    expect(normalizeEmail('')).toBeNull()
    expect(normalizeEmail(undefined)).toBeNull()
  })
})

describe('normalizePlate', () => {
  it('uppercases and strips spaces', () => {
    expect(normalizePlate(' กข 1234 ')).toBe('กข1234')
  })
})

describe('normalizeVin', () => {
  it('normalizes real vin', () => {
    expect(normalizeVin(' abc123 ')).toBe('ABC123')
  })
  it('rejects placeholder keys', () => {
    expect(normalizeVin('P0000001')).toBeNull()
    expect(isPlaceholderVehicleKey('P0000001')).toBe(true)
    expect(isPlaceholderVehicleKey('ABC')).toBe(false)
  })
})

describe('formatPlaceholderVehicleKey', () => {
  it('pads sequence', () => {
    expect(formatPlaceholderVehicleKey(12)).toBe('P0000012')
  })
})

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
