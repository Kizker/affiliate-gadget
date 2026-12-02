import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Admin Cancel Order Portal & Store Authorization Test Suite', () => {
  it('1. Admin Orders Page: Modal pembatalan pesanan di-render via createPortal dengan z-[99999]', () => {
    const ordersPagePath = path.join(
      process.cwd(),
      'src/app/dashboard/admin/orders/page.tsx'
    )
    const content = fs.readFileSync(ordersPagePath, 'utf-8')

    // Harus menggunakan createPortal ke document.body
    expect(content).toContain("import { createPortal } from 'react-dom'")
    expect(content).toContain('createPortal(')
    expect(content).toContain('document.body')

    // Z-index harus tinggi (z-[99999]) agar muncul di atas Radix DialogContent
    expect(content).toContain('z-[99999]')

    // Setelah cancel sukses, setSelectedOrder(null) harus dipanggil agar modal rincian otomatis tertutup
    expect(content).toContain('setSelectedOrder(null)')
  })

  it('2. API Cancel Order: Pengecekan otorisasi toko mendukung relasi produk di order.items', () => {
    const cancelRoutePath = path.join(
      process.cwd(),
      'src/app/api/orders/[orderId]/cancel/route.ts'
    )
    const content = fs.readFileSync(cancelRoutePath, 'utf-8')

    // Query include harus menyertakan product.storeId
    expect(content).toContain(
      'product: { select: { id: true, storeId: true } }'
    )

    // Validasi isStoreOwned harus memeriksa order.storeId ATAU items.some
    expect(content).toContain('const isStoreOwned =')
    expect(content).toContain('order.storeId === userStoreId')
    expect(content).toContain('i.product?.storeId === userStoreId')

    // Harus mengembalikan stok unit produk & varian
    expect(content).toContain('stock: { increment: item.quantity }')
    expect(content).toContain("status: 'CANCELLED'")
  })
})
