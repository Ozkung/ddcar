'use client'

import { useState, useEffect } from 'react'
import { Layout, Menu, Badge, Tooltip, ConfigProvider } from 'antd'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  CarOutlined, FileTextOutlined, BarChartOutlined,
  AppstoreOutlined, SwapOutlined, TeamOutlined, MenuFoldOutlined, MenuUnfoldOutlined,
  IdcardOutlined, SettingOutlined, MessageOutlined, GiftOutlined,
} from '@ant-design/icons'
import { Wrench } from 'lucide-react'
import { UserNav } from './UserNav'
import ThemeSwitcher from './ThemeSwitcher'
import { hasAnyPermission, hasPermission, PERMISSIONS } from '@/features/rbac/permissions'

interface Props {
  user: {
    name: string
    roleCode: string
    roleName: string
    permissions: string[]
    shopId: string
    shopName: string
    avatar?: string | null
  }
  pendingTransferCount: number
  children: React.ReactNode
}

export default function AppShell({ user, pendingTransferCount, children }: Props) {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)

  // Collapse by default on mobile
  useEffect(() => {
    if (window.innerWidth < 768) setCollapsed(true)
  }, [])

  const canSeeDashboard = hasAnyPermission(user, [PERMISSIONS.JOBS_CREATE, PERMISSIONS.JOBS_VIEW])
  const canSeeReport = hasPermission(user, PERMISSIONS.JOBS_VIEW)
  const canSeeAnalytics = hasPermission(user, PERMISSIONS.ANALYTICS_VIEW)
  const canSeeStock = hasPermission(user, PERMISSIONS.STOCK_VIEW)
  const canSeeUsers = hasAnyPermission(user, [PERMISSIONS.USERS_VIEW, PERMISSIONS.ROLES_VIEW])
  const canSeeLineOa = hasPermission(user, PERMISSIONS.SETTINGS_LINE_OA)
  const canSeeCrm = hasAnyPermission(user, [PERMISSIONS.CRM_CUSTOMERS_VIEW, PERMISSIONS.MEMBERS_VIEW])
  const canSeeRewards = hasPermission(user, PERMISSIONS.REWARDS_MANAGE)

  const navItems = [
    ...(canSeeDashboard ? [{
      key: '/dashboard',
      icon: <CarOutlined />,
      label: <Link href="/dashboard">รับรถเข้าซ่อม</Link>,
    }] : []),
    ...(canSeeReport ? [{
      key: '/report',
      icon: <FileTextOutlined />,
      label: <Link href="/report">รายงาน</Link>,
    }] : []),
    ...(canSeeAnalytics ? [{
      key: '/analytics',
      icon: <BarChartOutlined />,
      label: <Link href="/analytics">วิเคราะห์ข้อมูล</Link>,
    }] : []),
    ...(canSeeStock ? [{
      key: '/stock',
      icon: <AppstoreOutlined />,
      label: <Link href="/stock">คลังอะไหล่</Link>,
    }] : []),
    ...(canSeeUsers ? [{
      key: '/admin/users',
      icon: <TeamOutlined />,
      label: <Link href="/admin/users">จัดการผู้ใช้ &amp; สิทธิ์</Link>,
    }] : []),
    ...(canSeeLineOa ? [{
      key: '/admin/setup',
      icon: <SettingOutlined />,
      label: 'Setup',
      children: [{
        key: '/admin/setup/line-oa',
        icon: <MessageOutlined />,
        label: <Link href="/admin/setup/line-oa">Setup LINE OA</Link>,
      }, {
        key: '/admin/setup/rich-menu',
        icon: <AppstoreOutlined />,
        label: <Link href="/admin/setup/rich-menu">Rich Menu</Link>,
      }, {
        key: '/admin/setup/liff-registrations',
        icon: <CarOutlined />,
        label: <Link href="/admin/setup/liff-registrations">เพิ่มรถให้ลูกค้า</Link>,
      }],
    }] : []),
    ...(canSeeCrm ? [{
      key: '/admin/crm/customers',
      icon: <IdcardOutlined />,
      label: <Link href="/admin/crm/customers">ลูกค้า CRM</Link>,
    }] : []),
    ...(canSeeRewards ? [{
      key: '/admin/rewards',
      icon: <GiftOutlined />,
      label: <Link href="/admin/rewards">รางวัล</Link>,
    }] : []),
  ]

  // Match active key: exact for '/', prefix for others
  const setupChildKey = ['/admin/setup/line-oa', '/admin/setup/rich-menu', '/admin/setup/liff-registrations']
    .find(key => pathname.startsWith(key))
  const selectedKey = setupChildKey
    ?? navItems.find(item => pathname.startsWith(item.key))?.key
    ?? ''

  const siderWidth = 220
  const collapsedWidth = 64

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {/* Sidebar */}
      <Layout.Sider
        trigger={null}
        collapsible
        collapsed={collapsed}
        width={siderWidth}
        collapsedWidth={collapsedWidth}
        style={{
          background: '#1e293b',
          position: 'fixed',
          height: '100vh',
          left: 0,
          top: 0,
          zIndex: 100,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Logo */}
        <div style={{
          height: 56,
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'flex-start',
          padding: collapsed ? 0 : '0 20px',
          color: 'white',
          fontWeight: 700,
          fontSize: '1rem',
          gap: 8,
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          flexShrink: 0,
        }}>
          <Wrench size={18} />
          {!collapsed && <span>ดีดีช่างยนต์</span>}
        </div>

        {/* Nav menu */}
        <ConfigProvider theme={{ components: { Menu: { darkItemSelectedBg: 'rgba(37,99,235,0.2)', darkItemSelectedColor: '#2563eb' } } }}>
          <Menu
            mode="inline"
            theme="dark"
            selectedKeys={[selectedKey]}
            defaultOpenKeys={pathname.startsWith('/admin/setup') ? ['/admin/setup'] : []}
            style={{ background: 'transparent', border: 'none', flex: 1, marginTop: 8 }}
            items={navItems}
          />
        </ConfigProvider>

        {/* Footer links */}
        <div style={{
          borderTop: '1px solid rgba(255,255,255,0.08)',
          padding: collapsed ? '12px 0' : '12px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}>
          {collapsed ? (
            <>
              <Tooltip title="Privacy Policy" placement="right">
                <Link href="/privacy" style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11, textAlign: 'center', display: 'block' }}>P</Link>
              </Tooltip>
              <Tooltip title="Terms of Service" placement="right">
                <Link href="/terms" style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11, textAlign: 'center', display: 'block' }}>T</Link>
              </Tooltip>
            </>
          ) : (
            <>
              <Link href="/privacy" style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11 }}>Privacy Policy</Link>
              <Link href="/terms" style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11 }}>Terms of Service</Link>
            </>
          )}
        </div>
      </Layout.Sider>

      {/* Main area */}
      <Layout style={{
        marginLeft: collapsed ? collapsedWidth : siderWidth,
        transition: 'margin-left 0.2s',
      }}>
        {/* Topbar */}
        <Layout.Header style={{
          background: 'var(--surface)',
          padding: '0 16px',
          height: 56,
          lineHeight: '56px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          boxShadow: '0 1px 4px rgba(0,0,0,0.1)',
          position: 'sticky',
          top: 0,
          zIndex: 50,
        }}>
          <button
            onClick={() => setCollapsed(c => !c)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 8, display: 'flex', alignItems: 'center', color: 'var(--text)' }}
          >
            {collapsed ? <MenuUnfoldOutlined style={{ fontSize: 18 }} /> : <MenuFoldOutlined style={{ fontSize: 18 }} />}
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ThemeSwitcher />
            <UserNav name={user.name} roleName={user.roleName} shopName={user.shopName} avatar={user.avatar} />
          </div>
        </Layout.Header>

        {/* Page content */}
        <Layout.Content>
          {children}
        </Layout.Content>

      </Layout>
    </Layout>
  )
}

