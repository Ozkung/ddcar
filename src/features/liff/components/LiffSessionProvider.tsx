'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { resumeLiffSession, type LiffSession } from '../registration.actions'
import { getLiffConfig } from '../config.actions'

const KEY = 'ddreport-liff-session'

type LiffAuth = {
  /** Server-signed session, or null when this LINE user has not registered yet. */
  session: LiffSession | null
  /** Verified LINE ID token, used to register. */
  idToken: string | null
  /** false while LIFF init / resume is still in flight. */
  ready: boolean
  error: string | null
  setSession: (session: LiffSession) => void
}

const Context = createContext<LiffAuth>({
  session: null, idToken: null, ready: false, error: null, setSession: () => {},
})

/* ─── LIFF SDK ────────────────────────────────────────────────────────────── */

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    liff?: any
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let sdkPromise: Promise<any> | null = null

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function loadLiffSdk(): Promise<any> {
  if (window.liff) return Promise.resolve(window.liff)
  if (!sdkPromise) {
    sdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://static.line-scdn.net/liff/edge/2/sdk.js'
      script.async = true
      script.dataset.liffSdk = 'true'
      script.onload = () => (window.liff ? resolve(window.liff) : reject(new Error('โหลด LIFF SDK ไม่สำเร็จ')))
      script.onerror = () => reject(new Error('โหลด LIFF SDK ไม่สำเร็จ'))
      document.head.appendChild(script)
    })
  }
  return sdkPromise
}

const initCache = new Map<string, Promise<unknown>>()

/**
 * Obtains a LINE ID token, sending the visitor through LINE Login when needed.
 * Returns null while that redirect is in progress.
 */
async function acquireIdToken(liffId: string): Promise<string | null> {
  const liff = await loadLiffSdk()
  let init = initCache.get(liffId)
  if (!init) {
    init = liff.init({ liffId }) as Promise<unknown>
    initCache.set(liffId, init)
  }
  await init
  if (!liff.isLoggedIn?.()) {
    liff.login?.({ redirectUri: window.location.href })
    return null
  }
  return liff.getIDToken?.() ?? null
}

/* ─── Provider ────────────────────────────────────────────────────────────── */

export function LiffSessionProvider({ children }: { children: React.ReactNode }) {
  const shopCode = useSearchParams().get('shop')?.trim() || ''
  const [session, updateSession] = useState<LiffSession | null>(null)
  const [idToken, setIdToken] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bootstrapped = useRef('')

  const setSession = useCallback((value: LiffSession) => {
    updateSession(value)
    try { sessionStorage.setItem(KEY, JSON.stringify(value)) } catch { /* keep in memory only */ }
  }, [])

  useEffect(() => {
    if (!shopCode || bootstrapped.current === shopCode) return
    bootstrapped.current = shopCode
    setReady(false)
    setError(null)

    let active = true
    void (async () => {
      // Show any cached session first so the UI does not flash the registration
      // form; the resume below replaces it with a freshly signed one.
      try {
        const stored = sessionStorage.getItem(KEY)
        if (stored) {
          const parsed = JSON.parse(stored) as LiffSession
          if (parsed?.token && parsed.profile?.shopCode === shopCode) updateSession(parsed)
        }
      } catch { /* nothing cached in this tab */ }
      try {
        const { liffId } = await getLiffConfig(shopCode)
        if (!active) return
        if (!liffId) {
          setError('ร้านนี้ยังไม่ได้ตั้งค่า LIFF กรุณาติดต่อร้าน')
          return
        }

        const token = await acquireIdToken(liffId)
        if (!active || !token) return // redirecting to LINE Login: stay not-ready
        setIdToken(token)

        const result = await resumeLiffSession({ shopCode, idToken: token })
        if (!active) return
        if (result.ok) {
          setSession(result.session)
        } else if (result.reason === 'NOT_REGISTERED') {
          updateSession(null)
          try { sessionStorage.removeItem(KEY) } catch { /* ignore */ }
        } else {
          setError(result.error)
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'เชื่อมต่อ LINE ไม่สำเร็จ')
      } finally {
        if (active) setReady(true)
      }
    })()
    return () => { active = false }
  }, [shopCode, setSession])

  return (
    <Context.Provider value={{ session, idToken, ready, error, setSession }}>
      {children}
    </Context.Provider>
  )
}

export function useLiffSession() { return useContext(Context) }
