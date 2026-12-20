import LiffShell from '@/features/liff/components/LiffShell'
import LiffEmptyPage from '@/features/liff/components/LiffEmptyPage'
import { getLiffShop } from '@/features/liff/shop'

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ shop?: string }> }) {
  const { shop: code } = await searchParams
  const shop = await getLiffShop(code)
  return (
    <LiffShell active="billing" shop={shop}>
      <LiffEmptyPage title="รายการค่าใช้จ่าย" description="ยังไม่มีรายการค่าใช้จ่ายที่เชื่อมกับบัญชี LINE" />
    </LiffShell>
  )
}
