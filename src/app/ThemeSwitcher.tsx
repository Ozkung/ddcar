'use client'

import { Dropdown, Button } from 'antd'
import { SunOutlined, MoonOutlined, DesktopOutlined } from '@ant-design/icons'
import { useTheme, type ThemeMode } from './ThemeProvider'

const options = [
  { key: 'light', label: 'Light Theme', icon: <SunOutlined /> },
  { key: 'dark', label: 'Dark Theme', icon: <MoonOutlined /> },
  { key: 'system', label: 'System Theme', icon: <DesktopOutlined /> },
]

export default function ThemeSwitcher() {
  const { mode, setMode } = useTheme()
  const current = options.find(option => option.key === mode)!
  return (
    <Dropdown menu={{
      items: options,
      selectable: true,
      selectedKeys: [mode],
      onClick: ({ key }) => setMode(key as ThemeMode),
    }} trigger={['click']}>
      <Button type="text" icon={current.icon} aria-label="เลือกธีม" title="เลือกธีม" />
    </Dropdown>
  )
}
