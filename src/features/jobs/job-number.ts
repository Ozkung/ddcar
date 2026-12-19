import { BusinessError, type Transaction } from '@/features/shared/transactions'

export function formatJobNumber(date: string, sequence: number): string {
  return `DD-${date.replace(/-/g, '')}-${String(sequence).padStart(3, '0')}`
}

export async function nextJobNumber(tx: Transaction, date: string): Promise<string> {
  const parsed = new Date(`${date}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new BusinessError('วันที่ใบงานไม่ถูกต้อง')
  }
  const counter = await tx.jobNumberCounter.upsert({
    where: { date }, create: { date, value: 1 }, update: { value: { increment: 1 } },
  })
  return formatJobNumber(date, counter.value)
}
