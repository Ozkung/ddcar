import { LiffSessionProvider } from '@/features/liff/components/LiffSessionProvider'

export default function LiffLayout({ children }: { children: React.ReactNode }) {
  return <LiffSessionProvider>{children}</LiffSessionProvider>
}
