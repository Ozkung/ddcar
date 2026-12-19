import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import { ALL_PERMISSION_CODES, SYSTEM_ROLE_CODES } from '@/features/rbac/permissions'

const roleInclude = {
  include: {
    permissions: {
      select: { permission: { select: { code: true } } },
    },
  },
} as const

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

        if (!refCode || refCode.trim() === '') {
          // Admin path: email only, role must allow ADMIN login scope
          const user = await prisma.user.findFirst({
            where: {
              email: normalizedEmail,
              isActive: true,
              role: { loginScope: 'ADMIN' },
            },
            include: { shop: true, role: roleInclude },
            orderBy: { createdAt: 'asc' },
          })
          if (!user) return null
          const valid = await bcrypt.compare(password, user.password)
          if (!valid) return null
          const permissions = user.role.code === SYSTEM_ROLE_CODES.SUPER_ADMIN
            ? [...ALL_PERMISSION_CODES]
            : user.role.permissions.map(rp => rp.permission.code)
          return {
            id: user.id,
            name: user.name,
            email: user.email,
            roleId: user.role.id,
            roleCode: user.role.code,
            roleName: user.role.name,
            roleColor: user.role.color,
            permissions,
            shopId: user.shopId,
            shopName: user.shop?.name ?? '',
          }
        } else {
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
          const permissions = user.role.permissions.map(rp => rp.permission.code)
          return {
            id: user.id,
            name: user.name,
            email: user.email,
            roleId: user.role.id,
            roleCode: user.role.code,
            roleName: user.role.name,
            roleColor: user.role.color,
            permissions,
            shopId: user.shopId,
            shopName: shop.name,
          }
        }
      },
    }),
  ],
  callbacks: {
    jwt({ token, user, trigger, session }) {
      if (user) {
        token.id          = user.id!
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
