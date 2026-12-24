import type { DefaultSession } from 'next-auth'

declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      sessionVersion: number
      roleId: string
      roleCode: string
      roleName: string
      roleColor: string
      permissions: string[]
      shopId: string
      shopName: string
    } & DefaultSession['user']
  }

  interface User {
    sessionVersion: number
    roleId: string
    roleCode: string
    roleName: string
    roleColor: string
    permissions: string[]
    shopId: string
    shopName: string
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id: string
    sessionVersion: number
    roleId: string
    roleCode: string
    roleName: string
    roleColor: string
    permissions: string[]
    shopId: string
    shopName: string
  }
}
