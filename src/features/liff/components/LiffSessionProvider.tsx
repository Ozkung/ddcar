'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import type { LiffSession } from '../registration.actions'

const KEY = 'ddreport-liff-registration'
const Context = createContext<{ session: LiffSession | null; ready: boolean; setSession: (session: LiffSession) => void }>({
  session: null, ready: false, setSession: () => {},
})

export function LiffSessionProvider({ children }: { children: React.ReactNode }) {
  const [session, updateSession] = useState<LiffSession | null>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(KEY)
      if (stored) updateSession(JSON.parse(stored))
    } catch { /* No saved registration in this tab. */ }
    setReady(true)
  }, [])
  function setSession(value: LiffSession) {
    updateSession(value)
    try { sessionStorage.setItem(KEY, JSON.stringify(value)) } catch { /* Keep the current session in memory. */ }
  }
  return <Context.Provider value={{ session, ready, setSession }}>{children}</Context.Provider>
}

export function useLiffSession() { return useContext(Context) }
