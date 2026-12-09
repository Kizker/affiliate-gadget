import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import fs from 'fs'
import path from 'path'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

import { auth } from '@/auth'
import prisma from '@/lib/db'
import { POST as openStoreRoom } from '@/app/api/customer/chat/store-room/route'

describe('iOS Pull-to-Refresh Scroll Fix & CS Superadmin Exclusivity Across All Roles', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('1. iOS Pull-to-Refresh Scroll Stuck & Header Overlap Fix', () => {
    it('MobileTopNav, Wishlist, dan Mobile Checkout memakai fixed header + static spacer (tanpa sticky + translate3d)', () => {
      const files = [
        'src/components/layouts/mobile-top-nav.tsx',
        'src/app/dashboard/customer/wishlist/wishlist-client.tsx',
        'src/components/checkout/mobile-shopee-checkout-view.tsx',
      ]
      for (const rel of files) {
        const content = fs.readFileSync(path.resolve(rel), 'utf-8')
        expect(content).not.toContain('sticky top-1.5')
        expect(content).not.toContain('[transform:translate3d(0,0,0)]')
        expect(content).toContain('fixed left-0 right-0 top-1.5')
        expect(content).toContain('aria-hidden="true"')
      }
    })

    it('globals.css menonaktifkan overflow-anchor di mobile & MobileCatalogView menunda lazy-load saat scrollY <= 40', () => {
      const css = fs.readFileSync(
        path.resolve('src/styles/globals.css'),
        'utf-8'
      )
      expect(css).toContain('overflow-anchor: none;')

      const catalog = fs.readFileSync(
        path.resolve('src/components/gadget/mobile-catalog-view.tsx'),
        'utf-8'
      )
      expect(catalog).toContain('window.scrollY > 40')
      expect(catalog).toContain('if (window.scrollY <= 40) return')
    })

    it('IosScrollGuard membersihkan positive scroll drift pasca reload tanpa melawan negative pull-to-refresh', () => {
      const guard = fs.readFileSync(
        path.resolve('src/components/shared/ios-scroll-guard.tsx'),
        'utf-8'
      )
      expect(guard).toContain("navEntry?.type === 'reload'")
      expect(guard).toContain("navEntry?.type === 'back_forward'")
      expect(guard).toContain('if (!userTouched && window.scrollY > 4)')
      expect(guard).toContain("window.addEventListener('scroll', correctDrift")
      expect(guard).toContain(
        "window.addEventListener('pageshow', handlePageShow)"
      )
    })
  })

  describe('2. Chat CS Eksklusif ke Satu-Satunya SUPER_ADMIN (Semua Role Tidak Pernah Nyasar ke Mitra Servis)', () => {
    it('POST /api/customer/chat/store-room dengan isCs:true WAJIB mengecualikan room MITRA & mengembalikan SUPER_ADMIN', async () => {
      vi.mocked(auth).mockResolvedValue({
        user: { id: 'cust-1', role: 'CUSTOMER', email: 'cust@test.com' },
      } as any)

      vi.spyOn(prisma.user, 'findFirst').mockResolvedValue({
        id: 'superadmin-only-1',
        name: 'Super Admin',
        email: 'superadmin@affiliategadget.com',
        image: null,
        role: 'SUPER_ADMIN',
      } as any)

      const findRoomSpy = vi
        .spyOn(prisma.adminChatRoom, 'findFirst')
        .mockResolvedValue(null)
      const createRoomSpy = vi
        .spyOn(prisma.adminChatRoom, 'create')
        .mockResolvedValue({
          id: 'cs-room-1',
          customerId: 'cust-1',
          storeId: null,
          orderId: null,
          claimedById: 'superadmin-only-1',
        } as any)
      vi.spyOn(prisma.adminChatMessage, 'findMany').mockResolvedValue([])

      const req = new NextRequest(
        'http://localhost:3000/api/customer/chat/store-room',
        {
          method: 'POST',
          body: JSON.stringify({ isCs: true, type: 'cs' }),
        }
      )

      const res = await openStoreRoom(req)
      const data = await res.json()

      expect(res.status).toBe(200)
      expect(data.roomId).toBe('cs-room-1')
      expect(data.store.isCs).toBe(true)
      expect(data.claimedBy?.role).toBe('SUPER_ADMIN')
      expect(data.claimedBy?.id).toBe('superadmin-only-1')

      // Pastikan query findFirst secara ketat mengecualikan role MITRA dan pesan service_reference
      const whereArg = findRoomSpy.mock.calls[0]?.[0]?.where as any
      expect(whereArg.storeId).toBeNull()
      expect(JSON.stringify(whereArg.NOT)).toContain('MITRA')
      expect(JSON.stringify(whereArg.NOT)).toContain('service_reference')
      expect(JSON.stringify(whereArg.OR)).toContain('SUPER_ADMIN')
      expect(createRoomSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            storeId: null,
            claimedById: 'superadmin-only-1',
          }),
        })
      )
    })

    it('Seluruh endpoint chat CS (message, admin/rooms, admin/rooms/[id]/messages) mengecualikan room Mitra Servis untuk semua role', () => {
      const msgRoute = fs.readFileSync(
        path.resolve('src/app/api/customer/chat/message/route.ts'),
        'utf-8'
      )
      expect(msgRoute).toContain("claimedBy: { role: 'SUPER_ADMIN' }")
      expect(msgRoute).toContain("'MITRA'")

      const adminRooms = fs.readFileSync(
        path.resolve('src/app/api/admin/chat/rooms/route.ts'),
        'utf-8'
      )
      expect(adminRooms).toContain('const superAdminCsHelpWhere')
      expect(adminRooms).toContain("user.role === 'SUPER_ADMIN'")
      expect(adminRooms).toContain("user.role === 'ADMIN'")

      const adminMessages = fs.readFileSync(
        path.resolve('src/app/api/admin/chat/rooms/[roomId]/messages/route.ts'),
        'utf-8'
      )
      expect(adminMessages).toContain(
        'Chat Customer Service Platform ditangani secara eksklusif oleh Superadmin.'
      )
      expect(adminMessages).toContain("room.claimedBy?.role === 'SUPER_ADMIN'")

      const custChatPage = fs.readFileSync(
        path.resolve('src/app/dashboard/customer/chat/page.tsx'),
        'utf-8'
      )
      expect(custChatPage).toContain('isExplicitSuperAdminCs')
      expect(custChatPage).toContain('isMitraRoom || isCsParam')
    })
  })
})
