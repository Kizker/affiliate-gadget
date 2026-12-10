import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Tracking UI Simplified (LiveCourierTracker, CheckResiModal, /resi)', () => {
  const trackerPath = path.resolve(
    process.cwd(),
    'src/components/shipping/live-courier-tracker.tsx'
  )
  const resiPath = path.resolve(process.cwd(), 'src/app/resi/page.tsx')
  const checkResiPath = path.resolve(
    process.cwd(),
    'src/components/shipping/check-resi-modal.tsx'
  )

  const trackerContent = fs.readFileSync(trackerPath, 'utf8')
  const resiContent = fs.readFileSync(resiPath, 'utf8')
  const checkResiContent = fs.readFileSync(checkResiPath, 'utf8')

  it('LiveCourierTracker header shows only Estimasi without statusLabel prefix', () => {
    expect(trackerContent).toContain(
      "Estimasi: {data.estimatedDelivery || '1-2 Jam'}"
    )
    expect(trackerContent).not.toContain('{data.statusLabel} • Estimasi:')
  })

  it('LiveCourierTracker removes mandatory insurance footer box and Biteship gateway footer', () => {
    expect(trackerContent).not.toContain(
      'Paket ini diproteksi 100% asuransi kehilangan & kerusakan fisik'
    )
    expect(trackerContent).not.toContain(
      'Terhubung via Biteship Logistics Gateway'
    )
    expect(trackerContent).not.toContain('Real-Time Sync')
    expect(trackerContent).not.toContain('BiteshipLogo')
  })

  it('/resi page removes Biteship gateway branding and uses clean Estimasi label', () => {
    expect(resiContent).not.toContain('Integrasi Resmi Biteship Gateway')
    expect(resiContent).not.toContain('Powered by')
    expect(resiContent).not.toContain('BiteshipLogo')
    expect(resiContent).toContain('Estimasi')
  })

  it('CheckResiModal uses simplified Estimasi label without Biteship branding', () => {
    expect(checkResiContent).toContain('Estimasi: {data.estimatedDelivery}')
    expect(checkResiContent).not.toContain('BiteshipLogo')
  })
})
