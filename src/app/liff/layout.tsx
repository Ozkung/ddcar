import { Suspense } from 'react'
import { LiffSessionProvider } from '@/features/liff/components/LiffSessionProvider'

export default function LiffLayout({ children }: { children: React.ReactNode }) {
  // The provider reads ?shop= with useSearchParams, which needs a Suspense
  // boundary; keeping it in the layout means LIFF init runs once per visit
  // instead of on every tab change.
  return (
    <Suspense fallback={null}>
      <LiffSessionProvider>{children}</LiffSessionProvider>
    </Suspense>
  )
}
