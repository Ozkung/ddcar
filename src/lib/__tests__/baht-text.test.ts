import { bahtText } from '../baht-text'

describe('bahtText', () => {
  it.each([
    [0, 'ศูนย์บาทถ้วน'],
    [1, 'หนึ่งบาทถ้วน'],
    [10, 'สิบบาทถ้วน'],
    [11, 'สิบเอ็ดบาทถ้วน'],
    [21, 'ยี่สิบเอ็ดบาทถ้วน'],
    [100, 'หนึ่งร้อยบาทถ้วน'],
    [101, 'หนึ่งร้อยเอ็ดบาทถ้วน'],
    [222, 'สองร้อยยี่สิบสองบาทถ้วน'],
    [1250, 'หนึ่งพันสองร้อยห้าสิบบาทถ้วน'],
    [100000, 'หนึ่งแสนบาทถ้วน'],
    [1000000, 'หนึ่งล้านบาทถ้วน'],
    [1000001, 'หนึ่งล้านเอ็ดบาทถ้วน'],
    [2500000, 'สองล้านห้าแสนบาทถ้วน'],
  ])('reads %s baht', (amount, words) => {
    expect(bahtText(amount)).toBe(words)
  })

  it('reads satang', () => {
    expect(bahtText(11.5)).toBe('สิบเอ็ดบาทห้าสิบสตางค์')
    expect(bahtText(0.25)).toBe('ยี่สิบห้าสตางค์')
    expect(bahtText(99.99)).toBe('เก้าสิบเก้าบาทเก้าสิบเก้าสตางค์')
  })

  it('rounds to the satang', () => {
    expect(bahtText(1.005)).toBe('หนึ่งบาทหนึ่งสตางค์')
    expect(bahtText(1.004)).toBe('หนึ่งบาทถ้วน')
  })

  it('returns nothing for a negative or non-finite amount', () => {
    expect(bahtText(-1)).toBe('')
    expect(bahtText(Number.NaN)).toBe('')
  })
})
