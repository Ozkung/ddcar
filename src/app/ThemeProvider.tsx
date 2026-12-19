'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { ConfigProvider, theme as antdTheme } from 'antd'
import thTH from 'antd/locale/th_TH'

export type ThemeMode = 'light' | 'dark' | 'system'
type ColorScheme = 'light' | 'dark'

const STORAGE_KEY = 'ddreport-theme'
const ThemeContext = createContext<{
  mode: ThemeMode
  setMode: (mode: ThemeMode) => void
}>({ mode: 'system', setMode: () => {} })

function readMode(): ThemeMode {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system'
  } catch {
    return 'system'
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, updateMode] = useState<ThemeMode>('system')
  const [scheme, setScheme] = useState<ColorScheme>('light')

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = (selected: ThemeMode) => {
      const resolved = selected === 'system' ? (media.matches ? 'dark' : 'light') : selected
      updateMode(selected)
      setScheme(resolved)
      document.documentElement.dataset.theme = resolved
    }
    const onMediaChange = () => apply(readMode())
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) apply(readMode())
    }
    apply(readMode())
    media.addEventListener('change', onMediaChange)
    window.addEventListener('storage', onStorage)
    return () => {
      media.removeEventListener('change', onMediaChange)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  function setMode(selected: ThemeMode) {
    try { localStorage.setItem(STORAGE_KEY, selected) } catch { /* Storage may be unavailable. */ }
    const resolved = selected === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : selected
    updateMode(selected)
    setScheme(resolved)
    document.documentElement.dataset.theme = resolved
  }

  return (
    <ThemeContext.Provider value={{ mode, setMode }}>
      <ConfigProvider locale={thTH} theme={{
        algorithm: scheme === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        token: { fontFamily: 'Sarabun, sans-serif' },
      }}>
        {children}
      </ConfigProvider>
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  return useContext(ThemeContext)
}
