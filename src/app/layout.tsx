import type { Metadata } from 'next'
import localFont from 'next/font/local'
import { AntdRegistry } from '@ant-design/nextjs-registry'
import { SessionProvider } from 'next-auth/react'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getLiveAccessByUserId } from '@/features/rbac/rbac.service'
import { hasPermission, PERMISSIONS } from '@/features/rbac/permissions'
import AppShell from './AppShell'
import { ThemeProvider } from './ThemeProvider'
import PublicThemeSwitcher from './PublicThemeSwitcher'
import './globals.css'

const sarabun = localFont({
  src: [
    { path: '../../public/fonts/sarabun-400-thai.woff2',      weight: '400', style: 'normal' },
    { path: '../../public/fonts/sarabun-400-latin.woff2',     weight: '400', style: 'normal' },
    { path: '../../public/fonts/sarabun-400-latin-ext.woff2', weight: '400', style: 'normal' },
    { path: '../../public/fonts/sarabun-400-vietnamese.woff2',weight: '400', style: 'normal' },
    { path: '../../public/fonts/sarabun-600-thai.woff2',      weight: '600', style: 'normal' },
    { path: '../../public/fonts/sarabun-600-latin.woff2',     weight: '600', style: 'normal' },
    { path: '../../public/fonts/sarabun-600-latin-ext.woff2', weight: '600', style: 'normal' },
    { path: '../../public/fonts/sarabun-600-vietnamese.woff2',weight: '600', style: 'normal' },
    { path: '../../public/fonts/sarabun-700-thai.woff2',      weight: '700', style: 'normal' },
    { path: '../../public/fonts/sarabun-700-latin.woff2',     weight: '700', style: 'normal' },
    { path: '../../public/fonts/sarabun-700-latin-ext.woff2', weight: '700', style: 'normal' },
    { path: '../../public/fonts/sarabun-700-vietnamese.woff2',weight: '700', style: 'normal' },
  ],
  display: 'swap',
  variable: '--font-sarabun',
})

export const metadata: Metadata = {
  title: 'ดีดีช่างยนต์',
  description: 'ระบบจัดการงานซ่อมรถยนต์',
  manifest: '/manifest.json',
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'DDReport' },
  icons: {
    icon: [
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  other: { 'mobile-web-app-capable': 'yes' },
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth()
  const sessionUser = session?.user
  const liveAccess = sessionUser?.id ? await getLiveAccessByUserId(sessionUser.id) : null
  const user = sessionUser && liveAccess ? {
    name: liveAccess.name,
    roleCode: liveAccess.roleCode,
    roleName: liveAccess.roleName,
    permissions: liveAccess.permissions,
    shopId: liveAccess.shopId,
    shopName: liveAccess.shopName,
    avatar: liveAccess.avatar ?? sessionUser.image,
  } : null

  let pendingTransferCount = 0
  if (user && hasPermission(user, PERMISSIONS.JOBS_INCOMING_VIEW)) {
    pendingTransferCount = await prisma.jobTransfer.count({
      where: { toShopId: user.shopId, status: 'PENDING' },
    })
  }

  return (
    <html lang="th" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var m=localStorage.getItem('ddreport-theme');var d=m==='dark'||(m!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light'}catch(e){}})();` }} />
      </head>
      <body className={sarabun.className}>
        <SessionProvider>
          <AntdRegistry>
            <ThemeProvider>
              {!user && <PublicThemeSwitcher />}
              {user ? (
                <AppShell
                  user={user}
                  pendingTransferCount={pendingTransferCount}
                >
                  {children}
                </AppShell>
              ) : (
                <>
                  {children}
                  <footer style={{ textAlign: 'center', padding: '1.5rem', fontSize: 12, color: '#94a3b8' }}>
                    <a href="/privacy" style={{ color: '#94a3b8', marginRight: 16 }}>Privacy Policy</a>
                    <a href="/terms" style={{ color: '#94a3b8' }}>Terms of Service</a>
                  </footer>
                </>
              )}
            </ThemeProvider>
          </AntdRegistry>
        </SessionProvider>
      </body>
    </html>
  )
}
