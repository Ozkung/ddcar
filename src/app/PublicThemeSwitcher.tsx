'use client'

import { usePathname } from 'next/navigation'
import ThemeSwitcher from './ThemeSwitcher'

export default function PublicThemeSwitcher() {
  const pathname = usePathname()
  if (!['/login', '/register', '/setup', '/privacy', '/terms', '/offline'].includes(pathname)) return null
  return (
    <div style={{ position: 'fixed', top: 12, right: 12, zIndex: 100 }}>
      <ThemeSwitcher />
    </div>
  )
}
