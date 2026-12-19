import { auth } from '@/auth'
import { NextResponse } from 'next/server'

export default auth((req) => {
  const { pathname } = req.nextUrl
  const session = req.auth

  // ── Public paths — always allow ──────────────────────────────────────
  const isPublic =
    pathname === '/' ||
    pathname === '/about' ||
    pathname === '/price' ||
    pathname === '/contact' ||
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/privacy' ||
    pathname === '/terms' ||
    pathname === '/setup' ||
    pathname === '/offline' ||
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/api/setup')

  if (isPublic) return NextResponse.next()

  // ── No session → redirect to login ───────────────────────────────────
  if (!session) {
    return NextResponse.redirect(new URL('/login', req.url))
  }

  // Fine-grained permission checks run against live DB access in Server
  // Components and API routes so role/permission updates apply immediately.
  return NextResponse.next()
})

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|icon-|apple-touch|manifest\\.json|sw\\.js|workbox).*)',
  ],
}
