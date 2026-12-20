import Link from 'next/link'
import { CarOutlined, UserOutlined, HomeOutlined, FileTextOutlined, FormOutlined } from '@ant-design/icons'
import type { ReactNode } from 'react'

type LiffPage = 'register' | 'profile' | 'garage' | 'billing'
const pages = [
  { key: 'register', label: 'Register', icon: <FormOutlined /> },
  { key: 'profile', label: 'Profile', icon: <UserOutlined /> },
  { key: 'garage', label: 'Garage', icon: <CarOutlined /> },
  { key: 'billing', label: 'Billing', icon: <FileTextOutlined /> },
] as const

export default function LiffShell({ active, shop, children }: {
  active: LiffPage; shop: { name: string; refCode: string } | null; children: ReactNode
}) {
  const query = shop ? `?shop=${encodeURIComponent(shop.refCode)}` : ''
  return (
    <main style={{ maxWidth: 640, margin: '0 auto', padding: '20px 16px 32px' }}>
      <header style={{ marginBottom: 20 }}>
        <div style={{ color: '#4f83ee', fontSize: 12, fontWeight: 600 }}>DDReport · LINE OA</div>
        <h1 style={{ fontSize: 26, fontWeight: 700, color: 'var(--text)', margin: '4px 0' }}>
          <HomeOutlined /> {shop?.name ?? 'ศูนย์บริการ'}
        </h1>
      </header>
      <nav aria-label="เมนูบริการ" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6, marginBottom: 20 }}>
        {pages.map(page => (
          <Link key={page.key} href={`/liff/${page.key}${query}`} aria-current={active === page.key ? 'page' : undefined}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '10px 4px',
              border: '1px solid var(--border)', borderRadius: 12, textDecoration: 'none', fontSize: 12,
              background: active === page.key ? 'var(--selected)' : 'var(--surface)',
              color: active === page.key ? '#4f83ee' : 'var(--muted)', fontWeight: active === page.key ? 700 : 500 }}>
            <span style={{ fontSize: 19 }}>{page.icon}</span>{page.label}
          </Link>
        ))}
      </nav>
      {children}
    </main>
  )
}
