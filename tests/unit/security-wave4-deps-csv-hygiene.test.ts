import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import fs from 'fs'
import path from 'path'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

import { auth } from '@/auth'
import {
  sanitizeSpreadsheetCell,
  sanitizeCsvCell,
} from '@/lib/reports-export-format'
import { GET as blogAdminGet } from '@/app/api/admin/blog/route'
import { GET as chatTemplatesGet } from '@/app/api/admin/chat/templates/route'
import { POST as cartPost } from '@/app/api/cart/route'

describe('Security Wave 4 — Formula Injection, Deps, StepUp Secret & Medium RBAC Hardening', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('1. sanitizeSpreadsheetCell & sanitizeCsvCell menetralkan formula injection (=, +, -, @, tab, cr)', () => {
    expect(sanitizeSpreadsheetCell("=CMD|' /C calc'!A0")).toBe(
      "'=CMD|' /C calc'!A0"
    )
    expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1")
    expect(sanitizeSpreadsheetCell('-2+3')).toBe("'-2+3")
    expect(sanitizeSpreadsheetCell('@SUM(A1:A5)')).toBe("'@SUM(A1:A5)")
    expect(sanitizeSpreadsheetCell('Normal Name')).toBe('Normal Name')
    expect(sanitizeCsvCell('=1+1"quote')).toBe('"\'=1+1""quote"')
  })

  it('2. package.json tidak lagi memuat xlsx vulnerable & memiliki sharp/minimatch/yaml overrides aman', () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve('package.json'), 'utf-8')
    )
    expect(pkg.dependencies?.xlsx).toBeUndefined()
    expect(pkg.pnpm?.overrides?.sharp).toBe('^0.35.6')
    expect(pkg.pnpm?.overrides?.['minimatch@<4']).toBe('^3.1.4')
  })

  it('3. superadmin-stepup.ts tidak mengizinkan hardcoded secret di NODE_ENV=production', () => {
    const code = fs.readFileSync(
      path.resolve('src/lib/superadmin-stepup.ts'),
      'utf-8'
    )
    expect(code).not.toContain("'affiliate-gadget-stepup-signing-secret'")
    expect(code).toContain("process.env.NODE_ENV === 'production'")
  })

  it('4. /api/admin/blog menolak STORE_ADMIN (hanya SUPER_ADMIN & CONTENT_EDITOR) dan /api/admin/chat/templates menolak CUSTOMER', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'sa-1', role: 'STORE_ADMIN', storeId: 'store-1' },
    } as any)
    const blogRes = await blogAdminGet(
      new NextRequest('http://localhost:3000/api/admin/blog')
    )
    expect(blogRes.status).toBe(403)

    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'cust-1', role: 'CUSTOMER' },
    } as any)
    const tplRes = await chatTemplatesGet()
    expect(tplRes.status).toBe(403)
  })

  it('5. POST /api/cart menolak kuantitas negatif, desimal, atau > 100', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: 'cust-1', role: 'CUSTOMER' },
    } as any)

    for (const badQty of [-5, 0, 1.5, 999]) {
      const req = new NextRequest('http://localhost:3000/api/cart', {
        method: 'POST',
        body: JSON.stringify({
          type: 'PRODUCT',
          productId: 'prod-1',
          quantity: badQty,
        }),
      })
      const res = await cartPost(req)
      expect(res.status).toBe(400)
    }
  })

  it('6. Public technician detail tidak membocorkan email & phone; rental/[id] wajib isActive: true', () => {
    const techCode = fs.readFileSync(
      path.resolve('src/app/api/technicians/[id]/route.ts'),
      'utf-8'
    )
    expect(techCode).not.toContain('email: true')
    expect(techCode).not.toContain('phone: true')

    const rentalCode = fs.readFileSync(
      path.resolve('src/app/api/rental/[id]/route.ts'),
      'utf-8'
    )
    expect(rentalCode).toContain('where: { id, isActive: true }')
  })
})
