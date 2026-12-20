import LiffShell from '@/features/liff/components/LiffShell'
import PersonalRegistrationForm from '@/features/liff/components/PersonalRegistrationForm'
import { getLiffShop } from '@/features/liff/shop'

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ shop?: string }> }) {
  const { shop: code } = await searchParams
  const shop = await getLiffShop(code)
  return (
    <LiffShell active="register" shop={shop}>
      {shop ? <PersonalRegistrationForm shopCode={shop.refCode} shopName={shop.name} /> :
        <p style={{ color: 'var(--muted)' }}>กรุณาเปิดลิงก์ลงทะเบียนของอู่ที่ถูกต้อง</p>}
    </LiffShell>
  )
}
