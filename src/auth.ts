import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import {
  ALL_PERMISSION_CODES,
  isForgedSuperAdminRole,
  isSuperAdminRole,
} from '@/features/rbac/permissions'
import { rateLimit, resetRateLimit } from '@/lib/rate-limit'

const LOGIN_MAX_ATTEMPTS = 8
const LOGIN_WINDOW_MS = 15 * 60 * 1000

const roleInclude = {
  include: {
    permissions: {
      select: { permission: { select: { code: true } } },
    },
  },
} as const

type AuthorizedUser = {
  id: string
  name: string
  email: string
  sessionVersion: number
  roleId: string
  roleCode: string
  roleName: string
  roleColor: string
  permissions: string[]
  shopId: string
  shopName: string
}

type CandidateUser = {
  id: string
  name: string
  email: string
  password: string
  sessionVersion: number
  shopId: string
  role: {
    id: string
    code: string
    name: string
    color: string
    isSystem: boolean
    shopId: string | null
    permissions: { permission: { code: string } }[]
  }
}

function toAuthorizedUser(user: CandidateUser, shopName: string): AuthorizedUser | null {
  // A role carrying the Super Admin code that is not the seeded global one can
  // only come from tampering: `hasPermission` short-circuits on roleCode, so
  // honouring it would hand out every permission in the system.
  if (isForgedSuperAdminRole(user.role)) {
    console.error(`[auth] refusing login: role ${user.role.id} claims SUPER_ADMIN but is not the global system role`)
    return null
  }
  const permissions = isSuperAdminRole(user.role)
    ? [...ALL_PERMISSION_CODES]
    : user.role.permissions.map(rp => rp.permission.code)
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    sessionVersion: user.sessionVersion,
    roleId: user.role.id,
    roleCode: user.role.code,
    roleName: user.role.name,
    roleColor: user.role.color,
    permissions,
    shopId: user.shopId,
    shopName,
  }
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    Credentials({
      credentials: {
        refCode: {},
        email: {},
        password: {},
      },
      async authorize(credentials) {
        const { refCode, email, password } = credentials as {
          refCode?: string
          email: string
          password: string
        }
        if (!email || !password) return null

        const normalizedEmail = email.trim().toLowerCase()

        // Throttle per identity. authorize() has no request headers, so this
        // cannot key on IP; it still bounds brute force against one account.
        const throttleKey = `login:${refCode?.trim().toUpperCase() ?? ''}:${normalizedEmail}`
        if (!rateLimit(throttleKey, LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_MS).allowed) return null

        if (!refCode || refCode.trim() === '') {
          // Admin path: e-mail only, role must allow ADMIN login scope.
          //
          // E-mail is unique per shop, not globally, so the same address can
          // exist in several shops. Picking one row (the oldest, say) would let
          // anyone squat a rival shop admin's address and lock them out, so try
          // every candidate and let the password decide which account is meant.
          const candidates = await prisma.user.findMany({
            where: {
              email: normalizedEmail,
              isActive: true,
              role: { loginScope: 'ADMIN' },
            },
            include: { shop: true, role: roleInclude },
            orderBy: { createdAt: 'asc' },
          })

          for (const user of candidates) {
            if (await bcrypt.compare(password, user.password)) {
              resetRateLimit(throttleKey)
              return toAuthorizedUser(user, user.shop?.name ?? '')
            }
          }
          return null
        }

        // Staff path: refCode + email, role must allow STAFF login scope
        const shop = await prisma.shop.findUnique({
          where: { refCode: refCode.trim().toUpperCase() },
        })
        if (!shop) return null
        const user = await prisma.user.findUnique({
          where: { email_shopId: { email: normalizedEmail, shopId: shop.id } },
          include: { role: roleInclude },
        })
        if (!user || !user.isActive) return null
        if (user.role.loginScope !== 'STAFF') return null
        const valid = await bcrypt.compare(password, user.password)
        if (!valid) return null
        resetRateLimit(throttleKey)
        return toAuthorizedUser(user, shop.name)
      },
    }),
  ],
  callbacks: {
    jwt({ token, user, trigger, session }) {
      if (user) {
        token.id             = user.id!
        token.sessionVersion = user.sessionVersion
        token.roleId      = user.roleId
        token.roleCode    = user.roleCode
        token.roleName    = user.roleName
        token.roleColor   = user.roleColor
        token.permissions = user.permissions
        token.shopId      = user.shopId
        token.shopName    = user.shopName
      }
      if (trigger === 'update' && session) {
        if (session.name) token.name = session.name
        if (session.image !== undefined) token.picture = session.image
      }
      return token
    },
    session({ session, token }) {
      session.user.id          = token.id as string
      session.user.sessionVersion = token.sessionVersion as number
      session.user.roleId      = token.roleId as string
      session.user.roleCode    = token.roleCode as string
      session.user.roleName    = token.roleName as string
      session.user.roleColor   = token.roleColor as string
      session.user.permissions = (token.permissions as string[]) ?? []
      session.user.shopId      = token.shopId as string
      session.user.shopName    = token.shopName as string
      return session
    },
  },
  pages: { signIn: '/login' },
  session: { strategy: 'jwt', maxAge: 8 * 60 * 60 },
})
