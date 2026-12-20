import LiffShell from '@/features/liff/components/LiffShell'
import ProfileClient from '@/features/liff/components/ProfileClient'
import { getLiffShop } from '@/features/liff/shop'

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ shop?: string }> }) {
  const { shop: code } = await searchParams
  const shop = await getLiffShop(code)
  return (
    <LiffShell active="profile" shop={shop}>
      <ProfileClient shopCode={shop?.refCode} />
    </LiffShell>
  )
}
