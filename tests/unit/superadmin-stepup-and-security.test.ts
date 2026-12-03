import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  issueStepUpToken,
  verifyStepUpToken,
  maskPhoneNumber,
  checkSuperadminStepUp,
} from '@/lib/superadmin-stepup'
import { canAssignRole } from '@/lib/role-guard'
import { NextRequest } from 'next/server'

describe('Superadmin Step-Up OTP & Security Hardening Suite', () => {
  const userId = 'usr_superadmin_01'

  describe('HMAC Step-Up Token Mechanism', () => {
    it('1. should issue a valid HMAC-signed step-up token and verify successfully', () => {
      const token = issueStepUpToken(userId)
      expect(typeof token).toBe('string')
      expect(token.includes('.')).toBe(true)

      const isValid = verifyStepUpToken(token, userId)
      expect(isValid).toBe(true)
    })

    it('2. should reject token if signature is tampered', () => {
      const token = issueStepUpToken(userId)
      const [payload, sig] = token.split('.')
      const tampered = `${payload}.${sig.slice(0, -2)}xx`

      const isValid = verifyStepUpToken(tampered, userId)
      expect(isValid).toBe(false)
    })

    it('3. should reject token if user ID does not match (anti-spoofing)', () => {
      const token = issueStepUpToken(userId)
      const isValid = verifyStepUpToken(token, 'usr_attacker_99')
      expect(isValid).toBe(false)
    })

    it('4. should reject malformed or null tokens gracefully', () => {
      expect(verifyStepUpToken(null, userId)).toBe(false)
      expect(verifyStepUpToken('', userId)).toBe(false)
      expect(verifyStepUpToken('invalid-token-no-dot', userId)).toBe(false)
      expect(verifyStepUpToken('too.many.dots.here', userId)).toBe(false)
    })
  })

  describe('Mask Phone Number Helper', () => {
    it('5. should mask indonesian mobile phone number properly', () => {
      expect(maskPhoneNumber('081289001122')).toBe('0812*****122')
      expect(maskPhoneNumber('081234567890')).toBe('0812*****890')
      expect(maskPhoneNumber('12345')).toBe('12345')
    })
  })

  describe('checkSuperadminStepUp Guard', () => {
    it('6. should allow non-SUPER_ADMIN actors without step-up token', async () => {
      const req = new NextRequest('http://localhost:3000/api/products', {
        method: 'POST',
      })
      const result = await checkSuperadminStepUp(
        req,
        'STORE_ADMIN',
        'usr_store_01'
      )
      expect(result.allowed).toBe(true)
    })

    it('7. should block SUPER_ADMIN if step-up token is missing', async () => {
      const req = new NextRequest('http://localhost:3000/api/products', {
        method: 'POST',
      })
      const result = await checkSuperadminStepUp(req, 'SUPER_ADMIN', userId)
      expect(result.allowed).toBe(false)
      if (!result.allowed) {
        expect(result.status).toBe(403)
        expect(result.code).toBe('STEP_UP_REQUIRED')
      }
    })

    it('8. should allow SUPER_ADMIN if valid step-up token is provided in header', async () => {
      const validToken = issueStepUpToken(userId)
      const req = new NextRequest('http://localhost:3000/api/products', {
        method: 'POST',
        headers: {
          'x-admin-stepup-token': validToken,
        },
      })
      const result = await checkSuperadminStepUp(req, 'SUPER_ADMIN', userId)
      expect(result.allowed).toBe(true)
    })
  })

  describe('Role Assignment Guard (canAssignRole)', () => {
    it('9. should allow SUPER_ADMIN to assign any role', () => {
      expect(canAssignRole('SUPER_ADMIN', 'ADMIN').ok).toBe(true)
      expect(canAssignRole('SUPER_ADMIN', 'SUPER_ADMIN').ok).toBe(true)
      expect(canAssignRole('SUPER_ADMIN', 'STORE_ADMIN').ok).toBe(true)
      expect(canAssignRole('SUPER_ADMIN', 'CUSTOMER').ok).toBe(true)
    })

    it('10. should block STORE_ADMIN from escalating to ADMIN or SUPER_ADMIN', () => {
      const tryAdmin = canAssignRole('STORE_ADMIN', 'ADMIN')
      expect(tryAdmin.ok).toBe(false)

      const trySuper = canAssignRole('STORE_ADMIN', 'SUPER_ADMIN')
      expect(trySuper.ok).toBe(false)

      const tryStore = canAssignRole('STORE_ADMIN', 'STORE_SALES')
      expect(tryStore.ok).toBe(true)

      const tryCust = canAssignRole('STORE_ADMIN', 'CUSTOMER')
      expect(tryCust.ok).toBe(true)
    })

    it('11. should reject invalid roles', () => {
      const res = canAssignRole('SUPER_ADMIN', 'HACKER_ROLE')
      expect(res.ok).toBe(false)
    })
  })

  describe('Server-Side 2FA Enforcement Clearance', () => {
    it('12. should issue and consume 2FA login clearance ticket for NextAuth', async () => {
      const { record2FaLoginClearance, consume2FaLoginClearance } =
        await import('@/lib/two-factor-store')
      const testEmail = 'user2fa@test.com'

      // Initially no clearance
      expect(consume2FaLoginClearance(testEmail)).toBe(false)

      // Record clearance upon successful OTP verification
      record2FaLoginClearance(testEmail)

      // First consumption succeeds
      expect(consume2FaLoginClearance(testEmail)).toBe(true)

      // Single-use: Second consumption fails immediately
      expect(consume2FaLoginClearance(testEmail)).toBe(false)
    })
  })
})
