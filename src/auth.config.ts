import type { NextAuthConfig } from 'next-auth'

export const authConfig = {
  basePath: '/api/auth',
  trustHost: true,
  pages: {
    signIn: '/login',
    error: '/auth/error',
  },
  session: {
    strategy: 'jwt',
    maxAge: 24 * 60 * 60, // 1 day
  },
  callbacks: {
    authorized({ auth, request }) {
      // Always return true - let middleware handle redirects manually
      // Returning false here triggers automatic redirect to login page
      // which can cause redirect loops with custom middleware logic
      const isLoggedIn = !!auth?.user
      const { pathname } = request.nextUrl

      // Only block non-authenticated users on protected routes
      // Let the request through and middleware will handle the rest
      const protectedRoutes = [
        '/dashboard/admin',
        '/dashboard/mitra',
        '/dashboard/teknisi',
        '/dashboard/after-sales',
        '/checkout',
      ]
      const isProtectedRoute = protectedRoutes.some((route) =>
        pathname.startsWith(route)
      )

      if (isProtectedRoute && !isLoggedIn) {
        return false // This will redirect to login
      }

      return true // Allow all other requests
    },
    // JWT callback - needed for middleware to read role
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id || ''
        token.role = user.role || 'CUSTOMER'
        token.name = user.name
        token.email = user.email

        token.image =
          user.image &&
          !user.image.startsWith('data:') &&
          user.image.length < 500
            ? user.image
            : null
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        token.isTechnician = (user as any).isTechnician || false
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        token.mitraStatus = (user as any).mitraStatus || null
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        token.storeId = (user as any).storeId || null
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        token.storeSlug = (user as any).storeSlug || null
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        token.isActive = (user as any).isActive !== false
      }
      if (!token.role) {
        token.role = 'CUSTOMER'
      }
      // Remove raw huge pictures to prevent bloat
      delete token.picture
      return token
    },
    // Session callback - needed for middleware to access user data
    async session({ session, token }) {
      if (session.user && token) {
        session.user.id = token.id as string
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        session.user.role = (token.role as any) || 'CUSTOMER'
        session.user.name = token.name as string
        session.user.email = token.email as string
        session.user.image = (token.image as string) || null
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ;(session.user as any).isTechnician = token.isTechnician as boolean
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ;(session.user as any).mitraStatus = token.mitraStatus as string | null
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ;(session.user as any).storeId =
          (token.storeId as string | null) || null
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ;(session.user as any).storeSlug =
          (token.storeSlug as string | null) || null
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ;(session.user as any).isActive = token.isActive !== false
      }
      return session
    },
    // Redirect callback - ensures OAuth redirects never use internal docker addresses (0.0.0.0:3000)
    async redirect({ url, baseUrl }) {
      const publicBase =
        (process.env.NEXT_PUBLIC_APP_URL &&
          !process.env.NEXT_PUBLIC_APP_URL.includes('0.0.0.0') &&
          process.env.NEXT_PUBLIC_APP_URL) ||
        (process.env.NEXTAUTH_URL &&
          !process.env.NEXTAUTH_URL.includes('0.0.0.0') &&
          process.env.NEXTAUTH_URL) ||
        baseUrl

      const cleanBase = publicBase.includes('0.0.0.0')
        ? 'https://affiliategadget.id'
        : publicBase

      if (url.startsWith('/')) {
        return `${cleanBase.replace(/\/$/, '')}${url}`
      }

      try {
        const parsed = new URL(url)
        const allowedOrigin = new URL(cleanBase).origin
        if (
          parsed.origin.includes('0.0.0.0') ||
          parsed.origin.startsWith('http://app:')
        ) {
          return `${cleanBase.replace(/\/$/, '')}${parsed.pathname}${parsed.search}`
        }
        // Security: Prevent Open Redirect — only allow same-origin redirect targets
        if (parsed.origin !== allowedOrigin) {
          return cleanBase
        }
        return url
      } catch {
        return cleanBase
      }
    },
  },
  providers: [], // Providers are configured in auth.ts
} satisfies NextAuthConfig
