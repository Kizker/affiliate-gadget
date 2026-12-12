import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'fs'
import path from 'path'
import prisma from '@/lib/db'
import { getGadgetDetail } from '@/lib/gadget-data'

vi.mock('@/lib/db', () => ({
  default: {
    product: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    orderItem: {
      groupBy: vi.fn(),
    },
  },
}))

describe('Admin Products Action Menu Overflow & Hidden Product Storefront Isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('1. Admin products list card removes overflow-hidden clipping and raises z-index when action dropdown is open', () => {
    const pageContent = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/dashboard/admin/products/page.tsx'),
      'utf-8'
    )

    // Outer card must not clip the absolute MoreVertical dropdown menu
    expect(pageContent).toContain("activeMenuId === p.id ? 'z-40' : ''")
    expect(pageContent).not.toContain(
      'className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white transition-all hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900"'
    )
    expect(pageContent).toContain('data-product-action-menu')
    expect(pageContent).toContain('z-50 mt-1 w-48')
    expect(pageContent).toContain('rounded-b-2xl border-t')
  })

  it('2. getGadgetDetail returns null for hidden products (isActive: false)', async () => {
    vi.mocked(prisma.product.findUnique).mockResolvedValue({
      id: 'prod-hidden-1',
      name: 'Samsung Galaxy Z Fold 8',
      isActive: false,
      variants: [],
      store: { id: 'store-1', name: 'Budi Gadgetin' },
    } as any)

    const result = await getGadgetDetail('prod-hidden-1')
    expect(result).toBeNull()
    expect(prisma.product.findFirst).not.toHaveBeenCalled()
  })

  it('3. etalase-db filters out inactive products on public queries and syncs product visibility to etalases', () => {
    const etalaseDb = fs.readFileSync(
      path.resolve(process.cwd(), 'src/lib/etalase-db.ts'),
      'utf-8'
    )

    expect(etalaseDb).toContain('...(onlyActive ? { isActive: true } : {})')
    expect(etalaseDb).toContain(
      'if (onlyActive && rawEtalase.isActive === false) return null'
    )
    expect(etalaseDb).toContain(
      'if (onlyActive && requestedProductId && !productsMap.has(requestedProductId))'
    )
    expect(etalaseDb).toContain(
      'export async function syncProductVisibilityToEtalases('
    )
    expect(etalaseDb).toContain(
      'export async function removeProductFromEtalases('
    )
  })

  it('4. Product CRUD & toggle APIs sync etalases and invalidate public caches', () => {
    const files = [
      'src/app/api/products/[id]/route.ts',
      'src/app/api/admin/products/[id]/route.ts',
      'src/app/api/products/route.ts',
      'src/app/api/admin/products/route.ts',
    ]

    for (const rel of files) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf-8')
      expect(content).toContain('@/lib/etalase-db')
    }

    const patchRoute = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/api/products/[id]/route.ts'),
      'utf-8'
    )
    expect(patchRoute).toContain('syncProductVisibilityToEtalases')
    expect(patchRoute).toContain('removeProductFromEtalases')
    expect(patchRoute).toContain('invalidatePublicGadgetsCache')
  })
})
