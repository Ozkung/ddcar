import { redirect } from 'next/navigation'

export default async function LiffHome({ searchParams }: { searchParams: Promise<{ shop?: string }> }) {
  const { shop } = await searchParams
  redirect(`/liff/register${shop ? `?shop=${encodeURIComponent(shop)}` : ''}`)
}
