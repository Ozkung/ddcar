const DIGITS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า']
const PLACES = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน']

/**
 * Reads a non-negative integer below one million the way Thai is spoken.
 * `afterMillions` marks a trailing group ("หนึ่งล้านเอ็ด", not "หนึ่งล้านหนึ่ง").
 */
function readBelowMillion(n: number, afterMillions: boolean): string {
  const digits = String(n)
  let out = ''
  for (let i = 0; i < digits.length; i++) {
    const d = Number(digits[i])
    const place = digits.length - 1 - i
    if (d === 0) continue
    if (place === 0 && d === 1 && (digits.length > 1 || afterMillions)) out += 'เอ็ด'
    else if (place === 1 && d === 2) out += 'ยี่สิบ'
    else if (place === 1 && d === 1) out += 'สิบ'
    else out += DIGITS[d] + PLACES[place]
  }
  return out
}

function readInt(n: number): string {
  if (n === 0) return DIGITS[0]!
  const millions = Math.floor(n / 1_000_000)
  const rest = n % 1_000_000
  const head = millions ? `${readInt(millions)}ล้าน` : ''
  return head + (rest ? readBelowMillion(rest, millions > 0) : '')
}

/**
 * Amount in words for a Thai receipt: "หนึ่งพันสองร้อยห้าสิบบาทถ้วน",
 * "สิบเอ็ดบาทห้าสิบสตางค์". Rounds to the satang.
 */
export function bahtText(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) return ''
  // EPSILON nudges 1.005 (stored as 1.00499…) up to 101 satang, as a human would round.
  const satang = Math.round((amount + Number.EPSILON) * 100)
  const baht = Math.floor(satang / 100)
  const rest = satang % 100
  if (baht === 0 && rest === 0) return 'ศูนย์บาทถ้วน'
  const bahtPart = baht ? `${readInt(baht)}บาท` : ''
  return bahtPart + (rest ? `${readInt(rest)}สตางค์` : 'ถ้วน')
}
