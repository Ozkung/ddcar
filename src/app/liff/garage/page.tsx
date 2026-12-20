import LiffShell from '@/features/liff/components/LiffShell'
import GarageClient from '@/features/liff/components/GarageClient'
import { getLiffShop } from '@/features/liff/shop'

export default async function GaragePage({ searchParams }: { searchParams: Promise<{ shop?: string }> }) {
  const { shop: code } = await searchParams
  const shop = await getLiffShop(code)
  return (
    <LiffShell active="garage" shop={shop}>
      <GarageClient shopCode={shop?.refCode} />
    </LiffShell>
  )
}
