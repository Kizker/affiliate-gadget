import NextAuth from 'next-auth'
import { PrismaAdapter } from '@auth/prisma-adapter'
import Credentials from 'next-auth/providers/credentials'
import Google from 'next-auth/providers/google'
import prisma from '@/lib/db'
import bcrypt from 'bcryptjs'
import { loginSchema, LOGIN_ERROR_CODES } from '@/lib/validations/auth'
import {
  extractClientIp,
  checkLoginRateLimit,
  checkAccountLockout,
  getLoginFailCount,
  incrementLoginFailCounter,
  resetLoginFailCounter,
  calculateProgressiveDelay,
} from '@/lib/login-security'
import { UserRole } from '@prisma/client'

import { authConfig } from './auth.config'

// Pre-computed valid bcrypt hash used for anti-enumeration timing attack mitigation
const DUMMY_HASH =
  '$2a$10$wT8K8J5p8z9V6d.2k4xO/.ySGe7fF7KkW2Qj5m1nI0t4eQx0fJtKy'

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  adapter: PrismaAdapter(prisma) as any, // Type assertion to bypass @auth/core version conflict
  trustHost: true,
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      // Security: Disable automatic email linking to prevent pre-hijacking of unverified password accounts
      allowDangerousEmailAccountLinking: false,
    }) as any,

    Credentials({
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials, req) {
        const validatedFields = loginSchema.safeParse(credentials)

        if (!validatedFields.success) {
          throw new Error(LOGIN_ERROR_CODES.INVALID_CREDENTIALS)
        }

        const { email, password } = validatedFields.data
        const clientIp = extractClientIp(req)

        // 1. Dual-layer rate limiting check (IP & Email)
        const rateLimit = await checkLoginRateLimit(clientIp, email)
        if (rateLimit.blocked) {
          if (rateLimit.reason === 'ip') {
            throw new Error(LOGIN_ERROR_CODES.RATE_LIMIT_IP)
          }
          throw new Error(LOGIN_ERROR_CODES.RATE_LIMIT_EMAIL)
        }

        // 2. Account Lockout check (5 failed attempts)
        const lockout = await checkAccountLockout(email)
        if (lockout.locked) {
          throw new Error(LOGIN_ERROR_CODES.ACCOUNT_LOCKED)
        }

        // 3. Progressive delay based on consecutive fail count (anti-brute-force timing)
        const previousFails = await getLoginFailCount(email)
        const delayMs = calculateProgressiveDelay(previousFails)
        if (delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, delayMs))
        }

        // 4. Query user record from database
        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true,
            name: true,
            email: true,
            password: true,
            role: true,
            image: true,
            storeId: true,
            store: { select: { slug: true } },
            mitraStatus: true,
            isActive: true,
            emailVerified: true,
            phone: true,
            twoFactorEnabled: true,
            tokenVersion: true,
            mitra: { select: { businessName: true } },
            technician: { select: { id: true } },
          },
        })

        // 5. Anti-Enumeration: Run dummy compare if user or password does not exist
        if (!user || !user.password) {
          await bcrypt.compare(password, DUMMY_HASH)
          await incrementLoginFailCounter(email)
          throw new Error(LOGIN_ERROR_CODES.INVALID_CREDENTIALS)
        }

        // 7. Verify Password BEFORE checking isActive to prevent pre-password account-status enumeration
        const passwordsMatch = await bcrypt.compare(password, user.password)
        if (!passwordsMatch) {
          await incrementLoginFailCounter(email)
          throw new Error(LOGIN_ERROR_CODES.INVALID_CREDENTIALS)
        }

        // 8. Check Active status (admin disable check; allow pending store/mitra applicants to enter waiting page)
        const isPendingStoreApplicant =
          (user.role === 'STORE_ADMIN' || user.role === 'MITRA') &&
          (user.mitraStatus === 'PENDING' ||
            user.mitraStatus === 'NEEDS_STORE_DATA' ||
            !user.mitraStatus) &&
          !user.storeId

        if (!user.isActive && !isPendingStoreApplicant) {
          throw new Error(LOGIN_ERROR_CODES.ACCOUNT_DISABLED)
        }

        // 8b. Server-Side 2FA Enforcement: Align with /api/auth/login-2fa policy
        // Customer accounts (non-exempt) AND any account with twoFactorEnabled MUST hold a verified 2FA clearance ticket.
        const exempt2FaRoles = [
          'SUPER_ADMIN',
          'ADMIN',
          'STORE_ADMIN',
          'STORE_SALES',
          'FINANCE_ADMIN',
          'CONTENT_EDITOR',
          'AFTER_SALES',
          'MITRA',
          'TECHNICIAN',
        ]
        const isStaffOrExempt =
          exempt2FaRoles.includes(user.role) ||
          email.endsWith('@affiliategadget.com') ||
          (process.env.NODE_ENV !== 'production' && email.endsWith('@test.com'))

        if (user.twoFactorEnabled || !isStaffOrExempt) {
          const { consume2FaLoginClearance } =
            await import('@/lib/two-factor-store')
          const isCleared = consume2FaLoginClearance(email)
          if (!isCleared) {
            throw new Error(LOGIN_ERROR_CODES.TWO_FACTOR_REQUIRED)
          }
        }

        // 9. Login Successful: Reset fail counter
        await resetLoginFailCounter(email)

        // 10. Device Detection & Fingerprint Security Tracking
        try {
          const { handleDeviceLogin } = await import('@/lib/device-fingerprint')
          const reqHeaders =
            req?.headers instanceof Headers
              ? req.headers
              : new Headers((req?.headers as Record<string, string>) || {})

          await handleDeviceLogin({
            userId: user.id,
            headers: reqHeaders,
            userRole: user.role,
            name: user.name || 'Pengguna',
            email: user.email,
            phone: user.phone || undefined,
          })
        } catch (deviceErr) {
          console.error('[Device Login Check Error]:', deviceErr)
        }

        // Return user data including cached fields to store in JWT
        const safeImage =
          user.image &&
          !user.image.startsWith('data:') &&
          user.image.length < 500
            ? user.image
            : null
        return {
          id: user.id,
          email: user.email,
          name: user.mitra?.businessName || user.name,
          image: safeImage,
          role: user.role,
          storeId: user.storeId,
          storeSlug: (user as any).store?.slug || null,
          mitraStatus: user.mitraStatus,
          isTechnician: !!user.technician,
          tokenVersion: (user as any).tokenVersion ?? 0,
        }
      },
    }),
  ],
  callbacks: {
    // Include authorized & safe redirect callbacks from authConfig
    authorized: authConfig.callbacks?.authorized,
    redirect: authConfig.callbacks?.redirect,
    async signIn({ user, account }) {
      if (account?.provider === 'google' && user?.email) {
        try {
          const existingUser = await prisma.user.findUnique({
            where: { email: user.email },
            select: { id: true, isActive: true, emailVerified: true },
          })
          if (existingUser && !existingUser.isActive) {
            return false // Account deactivated by admin
          }
          if (existingUser && !existingUser.emailVerified) {
            await prisma.user.update({
              where: { id: existingUser.id },
              data: { emailVerified: new Date() },
            })
          }
        } catch (e) {
          console.error('[Google SignIn Check Error]:', e)
        }
      }
      return true
    },
    async jwt({ token, user, trigger, session }: any) {
      // Handle client-side session update (e.g. after status change, role upgrade, or profile edit)
      if (trigger === 'update') {
        if (token.id) {
          try {
            const dbUser = await prisma.user.findUnique({
              where: { id: token.id },
              select: {
                name: true,
                image: true,
                role: true,
                storeId: true,
                store: { select: { slug: true } },
                mitraStatus: true,
                technician: { select: { id: true } },
              },
            })
            if (dbUser) {
              token.name = dbUser.name
              token.role = dbUser.role || 'CUSTOMER'
              token.storeId = dbUser.storeId
              token.storeSlug = dbUser.store?.slug || null
              token.mitraStatus = dbUser.mitraStatus
              token.isTechnician = !!dbUser.technician
              if (
                dbUser.image &&
                !dbUser.image.startsWith('data:') &&
                dbUser.image.length < 500
              ) {
                token.image = dbUser.image
              }
            }
          } catch (e) {
            console.error(
              'Error refreshing token from DB on update trigger:',
              e
            )
          }
        }

        // Security: Only allow benign display fields (name, image) from client session.update().
        // NEVER trust client-supplied role, storeId, or mitraStatus (always authoritative from DB!).
        if (session) {
          const updateData = session.user || session
          if (
            typeof updateData.image === 'string' &&
            !updateData.image.startsWith('data:') &&
            updateData.image.length < 500
          ) {
            token.image = updateData.image
          }
          if (typeof updateData.name === 'string') {
            token.name = updateData.name.slice(0, 100)
          }
        }
      }

      // Store essential user data in token
      if (user) {
        token.id = user.id
        token.role = user.role || 'CUSTOMER'
        token.name = user.name
        token.email = user.email

        token.image =
          user.image &&
          !user.image.startsWith('data:') &&
          user.image.length < 500
            ? user.image
            : null
        token.storeId = user.storeId || null
        token.storeSlug = (user as any).storeSlug || null
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        token.isTechnician = (user as any).isTechnician || false
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        token.mitraStatus = (user as any).mitraStatus || null
        token.tokenVersion =
          typeof (user as any).tokenVersion === 'number'
            ? (user as any).tokenVersion
            : 0
      }

      // Always sync role, storeId, mitraStatus, and tokenVersion from database so Superadmin role/status updates and password/session revocations apply immediately
      if (token.id) {
        try {
          const dbUser = await prisma.user.findUnique({
            where: { id: token.id as string },
            select: {
              role: true,
              storeId: true,
              mitraStatus: true,
              isActive: true,
              tokenVersion: true,
              store: { select: { slug: true } },
            },
          })
          if (dbUser) {
            // Security: Immediately invalidate JWT if user was deactivated by admin
            // (except pending STORE_ADMIN / MITRA applicants waiting on onboarding/pending screen)
            const isPendingApplicant =
              (dbUser.role === 'STORE_ADMIN' || dbUser.role === 'MITRA') &&
              (dbUser.mitraStatus === 'PENDING' ||
                dbUser.mitraStatus === 'NEEDS_STORE_DATA' ||
                !dbUser.mitraStatus) &&
              !dbUser.storeId

            if (dbUser.isActive === false && !isPendingApplicant) {
              return null
            }

            // Security: Immediately invalidate JWT if password changed or sessions revoked (tokenVersion incremented)
            const dbTokenVersion = dbUser.tokenVersion ?? 0
            if (typeof token.tokenVersion !== 'number') {
              token.tokenVersion = dbTokenVersion
            } else if (token.tokenVersion !== dbTokenVersion) {
              return null
            }

            token.role = dbUser.role || 'CUSTOMER'
            token.storeId = dbUser.storeId || null
            token.storeSlug = dbUser.store?.slug || null
            token.mitraStatus = dbUser.mitraStatus || null
            token.isActive = dbUser.isActive !== false
          } else {
            // User record was deleted from DB -> invalidate session
            return null
          }
        } catch {
          // ignore error to avoid blocking jwt
        }
      }

      // Remove raw huge picture to prevent bloat
      delete token.picture

      return token
    },
    async session({ session, token }) {
      // Include essential user data in session
      if (session.user && token) {
        session.user.id = token.id as string
        session.user.role = (token.role as UserRole) || 'CUSTOMER'
        session.user.name = token.name as string
        session.user.email = token.email as string
        session.user.image = (token.image as string) || null
        session.user.storeId = token.storeId as string | null
        session.user.storeSlug = (token.storeSlug as string | null) || null
        session.user.isTechnician = token.isTechnician as boolean
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ;(session.user as any).mitraStatus = token.mitraStatus as string | null
      }
      return session
    },
  },
  events: {
    // Clear old sessions when user signs in (for Google OAuth)
    async signIn({ user, account }) {
      if (user?.id && account?.provider === 'google') {
        try {
          // For Google OAuth, fetch additional data to cache
          const dbUser = await prisma.user.findUnique({
            where: { id: user.id },
            include: {
              mitra: { select: { businessName: true } },
              technician: { select: { id: true } },
            },
          })
          if (dbUser) {
            if (!dbUser.emailVerified) {
              await prisma.user.update({
                where: { id: user.id },
                data: { emailVerified: new Date() },
              })
            }
            // Update the user object with cached data for JWT
            user.name = dbUser.mitra?.businessName || dbUser.name
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ;(user as any).role = dbUser.role || 'CUSTOMER'
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ;(user as any).storeId = dbUser.storeId || null
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ;(user as any).mitraStatus = dbUser.mitraStatus
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ;(user as any).isTechnician = !!dbUser.technician
          }
        } catch {
          // Continue even if query fails
        }
      }
    },
  },
})
