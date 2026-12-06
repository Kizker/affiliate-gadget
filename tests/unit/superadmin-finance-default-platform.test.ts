import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Superadmin Finance Default Platform & Dropdown Ordering', () => {
  it('1. StoreSelect menempatkan PLATFORM_COMMISSION di urutan #1, ALL di urutan #2, lalu daftar cabang', () => {
    const filePath = path.join(
      process.cwd(),
      'src/components/dashboard/store-select.tsx'
    )
    const content = fs.readFileSync(filePath, 'utf-8')

    expect(content).toContain("value={value || 'PLATFORM_COMMISSION'}")

    const platformIdx = content.indexOf('value="PLATFORM_COMMISSION"')
    const allIdx = content.indexOf('value="ALL"')
    const storesMapIdx = content.indexOf('stores.map((st)')

    expect(platformIdx).toBeGreaterThan(-1)
    expect(allIdx).toBeGreaterThan(-1)
    expect(storesMapIdx).toBeGreaterThan(-1)

    expect(platformIdx).toBeLessThan(allIdx)
    expect(allIdx).toBeLessThan(storesMapIdx)
  })

  it('2. Halaman Finance Superadmin default ke PLATFORM_COMMISSION dan tetap mengirim storeId=ALL saat dipilih', () => {
    const pagePath = path.join(
      process.cwd(),
      'src/app/dashboard/admin/finance/page.tsx'
    )
    const pageContent = fs.readFileSync(pagePath, 'utf-8')

    expect(pageContent).toContain(
      "useState<string>(\n    'PLATFORM_COMMISSION'\n  )"
    )
    expect(pageContent).toContain("params.append('storeId', selectedStoreId)")
    expect(pageContent).toContain("selectedStoreId === 'ALL'")

    const headerPath = path.join(
      process.cwd(),
      'src/components/admin/finance/finance-header.tsx'
    )
    const headerContent = fs.readFileSync(headerPath, 'utf-8')
    expect(headerContent).toContain(
      "value={selectedStoreId || 'PLATFORM_COMMISSION'}"
    )
    expect(headerContent).toContain(
      'onChange={(val) => setSelectedStoreId(val)}'
    )
  })

  it('3. API Finance default ke isPlatformCommissionOnly untuk SUPER_ADMIN tanpa storeId dan isConsolidated untuk storeId=ALL', () => {
    const apiPath = path.join(
      process.cwd(),
      'src/app/api/admin/finance/route.ts'
    )
    const content = fs.readFileSync(apiPath, 'utf-8')

    expect(content).toContain(
      "(!rawStoreParam || rawStoreParam === 'PLATFORM_COMMISSION')"
    )
    expect(content).toContain("rawStoreParam === 'ALL'")
  })

  it('4. API Reports & Export mengecualikan PLATFORM_COMMISSION agar tidak dianggap storeId fisik', () => {
    const reportsPath = path.join(
      process.cwd(),
      'src/app/api/admin/reports/route.ts'
    )
    const exportPath = path.join(
      process.cwd(),
      'src/app/api/admin/reports/export/route.ts'
    )

    expect(fs.readFileSync(reportsPath, 'utf-8')).toContain(
      "queryStoreId !== 'PLATFORM_COMMISSION'"
    )
    expect(fs.readFileSync(exportPath, 'utf-8')).toContain(
      "queryStoreId !== 'PLATFORM_COMMISSION'"
    )
  })
})
