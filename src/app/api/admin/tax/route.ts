import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { getRedis } from '@/lib/redis'
import {
  checkSuperadminStepUp,
  confirmSuperadminStepUpOtp,
} from '@/lib/superadmin-stepup'
import { isAdminStaffRole } from '@/lib/dashboard-utils'
import { SUPERADMIN_HOLDING_BANK_ACCOUNT } from '@/lib/finance-constants'
import { calculateRejectedReturnShareRatio } from '@/lib/order-return-utils'

// In-process mutex fallback complementing Redis NX lock for tax withdrawals
const activeTaxWithdrawalLocks = new Set<string>()
import {
  getTaxConfigData,
  saveTaxConfigData,
  calculateActiveTaxesForOrder,
  TaxTypeId,
  OrderTaxLineItem,
} from '@/lib/tax/tax-config-store'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(req: NextRequest) {
  try {
    const session = await auth()
    if (
      !session?.user?.id ||
      !['SUPER_ADMIN', 'STORE_ADMIN', 'FINANCE_ADMIN'].includes(
        session.user.role
      )
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, role: true, storeId: true },
    })

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const isStoreAdmin =
      user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES'
    const url = new URL(req.url)
    const qStoreId = url.searchParams.get('storeId')

    const configData = getTaxConfigData()

    // Security (CRIT-02): Unassigned/pending STORE_ADMIN with storeId === null MUST NOT read global tax records!
    if (isStoreAdmin && !user.storeId) {
      return NextResponse.json({
        success: true,
        isSuperAdmin: false,
        taxes: configData.taxes,
        remittances: [],
        withdrawals: [],
        summary: {
          totalCollectedSettled: 0,
          totalInEscrowTax: 0,
          totalRemitted: 0,
          totalWithdrawn: 0,
          netPayableTaxBalance: 0,
          activeTaxCount: configData.taxes.filter((t) => t.isEnabled).length,
        },
        breakdownByTax: [],
        ledger: [],
        updatedAt: configData.updatedAt,
      })
    }

    const targetStoreId = isStoreAdmin
      ? user.storeId
      : qStoreId && qStoreId !== 'ALL'
        ? qStoreId
        : undefined

    // Fetch all valid orders (PAID, IN_PROGRESS, SHIPPED, COMPLAINED, COMPLETED) to compute tax pool & ledger
    const orders = await prisma.order.findMany({
      where: {
        status: {
          in: ['PAID', 'IN_PROGRESS', 'SHIPPED', 'COMPLAINED', 'COMPLETED'],
        },
        ...(targetStoreId
          ? {
              OR: [
                { storeId: targetStoreId },
                { items: { some: { product: { storeId: targetStoreId } } } },
              ],
            }
          : {}),
      },
      include: {
        store: {
          select: {
            id: true,
            name: true,
            companyName: true,
            taxId: true,
          },
        },
        user: {
          select: {
            name: true,
          },
        },
        items: {
          select: {
            id: true,
            productId: true,
            quantity: true,
            price: true,
            variantName: true,
            product: { select: { id: true, name: true } },
          },
        },
        returnRequests: {
          select: {
            status: true,
            type: true,
            description: true,
            refundAmount: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 250,
    })

    let totalCollectedSettled = 0 // dari pesanan COMPLETED (sudah dipotong dari saldo siap cair toko)
    let totalInEscrowTax = 0 // dari pesanan PAID / IN_PROGRESS / SHIPPED
    const breakdownByTaxId: Record<
      string,
      { settledAmount: number; escrowAmount: number; txCount: number }
    > = {}

    configData.taxes.forEach((t) => {
      breakdownByTaxId[t.id] = {
        settledAmount: 0,
        escrowAmount: 0,
        txCount: 0,
      }
    })

    const taxLedger: Array<{
      id: string
      orderId: string
      orderNumber: string
      storeName: string
      companyName: string
      npwp: string
      customerName: string
      orderStatus: string
      subtotalAfterDiscount: number
      totalTaxDeducted: number
      taxItems: Array<{
        id: string
        shortName: string
        amount: number
        ebillingKapKjs: string
      }>
      date: string
    }> = []

    for (const order of orders) {
      const subtotalAfterDiscount = Math.max(
        0,
        (order.subtotal || 0) - (order.discountAmount || 0)
      )

      // Ambil snapshot rincian pajak saat transaksi dibuat (immutable: tidak berubah retroaktif jika status pajak diubah)
      const orderTaxItems = (
        Array.isArray((order as any).taxDetails)
          ? (order as any).taxDetails
          : []
      ) as OrderTaxLineItem[]
      const totalTaxDeducted = orderTaxItems.reduce(
        (acc, t) => acc + (t.amount || 0),
        0
      )

      if (totalTaxDeducted > 0) {
        const returns = Array.isArray((order as any).returnRequests)
          ? ((order as any).returnRequests as Array<{
              status: string
              type: string
              description?: string | null
              refundAmount?: number | null
            }>)
          : []
        const hasActiveReturn = returns.some((r) =>
          ['PENDING', 'IN_REVIEW', 'APPROVED'].includes(r.status)
        )
        const completedRefunds = returns
          .filter((r) => r.status === 'COMPLETED' && r.type === 'REFUND')
          .reduce((acc, r) => acc + (Number(r.refundAmount) || 0), 0)
        const nonRefundedRatio =
          subtotalAfterDiscount > 0
            ? Math.max(
                0,
                Math.min(
                  1,
                  (subtotalAfterDiscount - completedRefunds) /
                    subtotalAfterDiscount
                )
              )
            : 1
        const effectiveTotalTax = Math.round(
          totalTaxDeducted * nonRefundedRatio
        )

        let settledRatio = 0
        if (order.status === 'COMPLETED' && !hasActiveReturn) {
          settledRatio = 1
        } else {
          const rejShare = calculateRejectedReturnShareRatio({
            subtotal: order.subtotal,
            items: (order as any).items || [],
            returnRequests: returns,
          })
          if (rejShare.ratio > 0) {
            settledRatio = Math.min(1, rejShare.ratio)
          }
        }

        const settledTaxForOrder = Math.round(effectiveTotalTax * settledRatio)
        const escrowTaxForOrder = Math.max(
          0,
          effectiveTotalTax - settledTaxForOrder
        )

        totalCollectedSettled += settledTaxForOrder
        totalInEscrowTax += escrowTaxForOrder

        orderTaxItems.forEach((item) => {
          if (!breakdownByTaxId[item.id]) {
            breakdownByTaxId[item.id] = {
              settledAmount: 0,
              escrowAmount: 0,
              txCount: 0,
            }
          }
          const itemEffective = Math.round(item.amount * nonRefundedRatio)
          const itemSettled = Math.round(itemEffective * settledRatio)
          const itemEscrow = Math.max(0, itemEffective - itemSettled)
          breakdownByTaxId[item.id].settledAmount += itemSettled
          breakdownByTaxId[item.id].escrowAmount += itemEscrow
          breakdownByTaxId[item.id].txCount += 1
        })

        taxLedger.push({
          id: `tax-${order.id}`,
          orderId: order.id,
          orderNumber: order.orderNumber,
          storeName: order.store?.name || 'Toko Cabang',
          companyName: order.store?.companyName || 'PT Mitra Toko',
          npwp: order.store?.taxId || 'Terdaftar KPP Pratama',
          customerName: order.user?.name || 'Pembeli',
          orderStatus:
            settledRatio >= 0.9999 && order.status !== 'COMPLETED'
              ? 'COMPLETED'
              : order.status,
          subtotalAfterDiscount,
          totalTaxDeducted: effectiveTotalTax,
          taxItems: orderTaxItems.map((i) => ({
            id: i.id,
            shortName: i.shortName,
            amount: i.amount,
            ebillingKapKjs: i.ebillingKapKjs,
          })),
          date: (order.completedAt || order.createdAt).toISOString(),
        })
      }
    }

    const totalTaxWithdrawn = (configData.withdrawals || []).reduce(
      (acc, w) => acc + (Number(w.amount) || 0),
      0
    )
    const availableTaxBalance = Math.max(
      0,
      totalCollectedSettled - totalTaxWithdrawn
    )

    return NextResponse.json({
      success: true,
      canManageConfig: user.role === 'SUPER_ADMIN',
      role: user.role,
      taxes: configData.taxes.map((t) => ({
        ...t,
        stats: breakdownByTaxId[t.id] || {
          settledAmount: 0,
          escrowAmount: 0,
          txCount: 0,
        },
      })),
      summary: {
        activeTaxCount: configData.taxes.filter((t) => t.isEnabled).length,
        totalCollectedSettled,
        totalInEscrowTax,
        totalTaxWithdrawn,
        availableTaxBalance,
      },
      taxLedger,
      superadminBankAccount: {
        bankName: SUPERADMIN_HOLDING_BANK_ACCOUNT.bankName,
        accountNumber: SUPERADMIN_HOLDING_BANK_ACCOUNT.accountNumber,
        accountName: SUPERADMIN_HOLDING_BANK_ACCOUNT.accountName,
      },
      // Security: Only SUPER_ADMIN & FINANCE_ADMIN may see global platform tax withdrawals/bank accounts
      withdrawals:
        user.role === 'SUPER_ADMIN' || user.role === 'FINANCE_ADMIN'
          ? configData.withdrawals || []
          : [],
      remittances:
        user.role === 'SUPER_ADMIN' || user.role === 'FINANCE_ADMIN'
          ? configData.remittances || []
          : [],
      updatedAt: configData.updatedAt,
    })
  } catch (error) {
    console.error('[Tax API GET Error]:', error)
    return NextResponse.json(
      { error: 'Gagal memuat konfigurasi & kas pajak' },
      { status: 500 }
    )
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json(
        { error: 'Hanya Superadmin yang dapat mengubah konfigurasi pajak UU' },
        { status: 403 }
      )
    }

    const body = await req.json()

    // 1. Toggle atau update tarif pajak (Aksi operasional kebijakan - TIDAK memerlukan OTP WhatsApp)
    if (Array.isArray(body.taxes)) {
      const updated = saveTaxConfigData({
        taxes: body.taxes.map((t: any) => ({
          id: t.id as TaxTypeId,
          isEnabled: Boolean(t.isEnabled),
          rate:
            typeof t.rate === 'number' && Number.isFinite(t.rate) && t.rate >= 0
              ? t.rate
              : undefined,
        })),
      })
      return NextResponse.json({
        success: true,
        message: 'Konfigurasi pajak berhasil diperbarui',
        taxes: updated.taxes,
      })
    }

    // 2. Aksi Penarikan Dana Pajak (Withdrawal Kas Nyata Pajak - Verifikasi OTP inline di dalam modal yang sama)
    if (body.action === 'WITHDRAW_TAX') {
      let inlineStepUpToken: string | undefined
      const rawOtp = typeof body.otpCode === 'string' ? body.otpCode.trim() : ''

      if (rawOtp) {
        const verifyRes = await confirmSuperadminStepUpOtp(
          session.user.id,
          rawOtp
        )
        if (!verifyRes.success || !verifyRes.token) {
          return NextResponse.json(
            { error: verifyRes.error || 'Kode OTP tidak valid' },
            { status: 400 }
          )
        }
        inlineStepUpToken = verifyRes.token
      } else {
        const stepUp = await checkSuperadminStepUp(
          req,
          session.user.role,
          session.user.id
        )
        if (!stepUp.allowed) {
          return NextResponse.json(
            {
              error:
                'Masukkan kode OTP 6 digit yang dikirim ke WhatsApp untuk menarik saldo pajak.',
            },
            { status: 400 }
          )
        }
      }

      const { amount, notes } = body
      const bankName = body.bankName || SUPERADMIN_HOLDING_BANK_ACCOUNT.bankName
      const accountNumber =
        body.accountNumber || SUPERADMIN_HOLDING_BANK_ACCOUNT.accountNumber
      const accountName =
        body.accountName || SUPERADMIN_HOLDING_BANK_ACCOUNT.accountName
      const numAmount = Math.round(Number(amount))

      if (!Number.isFinite(numAmount) || numAmount <= 0) {
        return NextResponse.json(
          { error: 'Nominal penarikan dana pajak tidak valid' },
          { status: 400 }
        )
      }

      // Security: Acquire distributed Redis NX lock + in-process mutex to prevent TOCTOU double-withdrawal of tax pool
      const taxLockKey = 'lock:tax-withdraw:global'
      if (activeTaxWithdrawalLocks.has(taxLockKey)) {
        return NextResponse.json(
          {
            error:
              'Penarikan kas pajak sedang diproses oleh permintaan lain. Mohon tunggu sebentar.',
          },
          { status: 409 }
        )
      }
      activeTaxWithdrawalLocks.add(taxLockKey)

      let redisTaxLockAcquired = false
      let redisClient: Awaited<ReturnType<typeof getRedis>> = null
      try {
        redisClient = await getRedis()
        if (redisClient && redisClient.isOpen) {
          const setRes = await redisClient.set(taxLockKey, session.user.id, {
            NX: true,
            PX: 30000,
          })
          if (!setRes) {
            activeTaxWithdrawalLocks.delete(taxLockKey)
            return NextResponse.json(
              {
                error:
                  'Penarikan kas pajak sedang diproses oleh permintaan lain. Mohon tunggu sebentar.',
              },
              { status: 409 }
            )
          }
          redisTaxLockAcquired = true
        }
      } catch {
        // Fallback safely to in-process mutex if Redis unavailable
      }

      try {
        // Hitung live settled tax pool murni dari snapshot pajak riil order.taxDetails (NON-retroaktif!)
        // Mencakup pesanan COMPLETED (tanpa retur aktif) & porsi item dengan pengajuan retur ditolak (REJECTED)
        const configData = getTaxConfigData()
        const settledCandidateOrders = await prisma.order.findMany({
          where: {
            OR: [
              { status: 'COMPLETED' },
              {
                status: {
                  in: ['SHIPPED', 'IN_PROGRESS', 'PAID', 'COMPLAINED'],
                },
                returnRequests: {
                  some: { status: 'REJECTED' },
                },
              },
            ],
          },
          select: {
            status: true,
            subtotal: true,
            discountAmount: true,
            taxDetails: true,
            items: {
              select: {
                id: true,
                productId: true,
                quantity: true,
                price: true,
                variantName: true,
                product: { select: { id: true, name: true } },
              },
            },
            returnRequests: {
              select: {
                status: true,
                type: true,
                description: true,
                refundAmount: true,
              },
            },
          },
        })

        let totalSettled = 0
        for (const order of settledCandidateOrders) {
          const orderTaxItems = (
            Array.isArray((order as any).taxDetails)
              ? (order as any).taxDetails
              : []
          ) as OrderTaxLineItem[]
          const totalTax = orderTaxItems.reduce(
            (acc, t) => acc + (Number(t.amount) || 0),
            0
          )
          if (totalTax <= 0) continue

          const returns = Array.isArray((order as any).returnRequests)
            ? ((order as any).returnRequests as Array<{
                status: string
                type: string
                description?: string | null
                refundAmount?: number | null
              }>)
            : []
          const hasActiveReturn = returns.some((r) =>
            ['PENDING', 'IN_REVIEW', 'APPROVED'].includes(r.status)
          )
          const subAfterDisc = Math.max(
            0,
            (order.subtotal || 0) - (order.discountAmount || 0)
          )
          const completedRefunds = returns
            .filter((r) => r.status === 'COMPLETED' && r.type === 'REFUND')
            .reduce((acc, r) => acc + (Number(r.refundAmount) || 0), 0)
          const nonRefundedRatio =
            subAfterDisc > 0
              ? Math.max(
                  0,
                  Math.min(1, (subAfterDisc - completedRefunds) / subAfterDisc)
                )
              : 1
          const effectiveTax = Math.round(totalTax * nonRefundedRatio)

          let settledRatio = 0
          if (order.status === 'COMPLETED' && !hasActiveReturn) {
            settledRatio = 1
          } else {
            const rejShare = calculateRejectedReturnShareRatio({
              subtotal: order.subtotal,
              items: (order as any).items || [],
              returnRequests: returns,
            })
            settledRatio = Math.min(1, rejShare.ratio)
          }

          totalSettled += Math.round(effectiveTax * settledRatio)
        }

        const totalAlreadyWithdrawn = (configData.withdrawals || []).reduce(
          (acc, w) => acc + (Number(w.amount) || 0),
          0
        )
        const currentAvailable = Math.max(
          0,
          totalSettled - totalAlreadyWithdrawn
        )

        if (numAmount > currentAvailable) {
          return NextResponse.json(
            {
              error: `Saldo kas pajak tidak mencukupi. Saldo siap tarik: Rp ${currentAvailable.toLocaleString('id-ID')}`,
            },
            { status: 400 }
          )
        }

        const updated = saveTaxConfigData({
          newWithdrawal: {
            amount: numAmount,
            bankName: String(bankName).trim(),
            accountNumber: String(accountNumber).trim(),
            accountName: String(accountName).trim(),
            requestedBy: session.user.name || 'Super Admin',
            notes: notes
              ? String(notes).trim()
              : 'Pencairan Kas Penampungan Pajak',
          },
        })

        const res = NextResponse.json({
          success: true,
          message: 'Penarikan dana kas pajak berhasil diproses!',
          withdrawals: updated.withdrawals,
          newWithdrawal: updated.withdrawals[0],
        })
        if (inlineStepUpToken) {
          res.cookies.set('ag_admin_stepup', inlineStepUpToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            path: '/',
            maxAge: 600,
          })
        }
        return res
      } finally {
        activeTaxWithdrawalLocks.delete(taxLockKey)
        if (redisTaxLockAcquired && redisClient && redisClient.isOpen) {
          await redisClient.del(taxLockKey).catch(() => {})
        }
      }
    }

    // 3. Catat penyetoran pajak ke Kas Negara (e-Billing DJP / NTPN)
    if (body.action === 'RECORD_REMITTANCE') {
      const stepUp = await checkSuperadminStepUp(
        req,
        session.user.role,
        session.user.id
      )
      if (!stepUp.allowed) {
        return NextResponse.json(
          {
            error: stepUp.message,
            code: stepUp.code,
            maskedPhone: stepUp.maskedPhone,
          },
          { status: stepUp.status }
        )
      }

      const { periodLabel, ntpnNumber, billingCode, amount, taxTypes, notes } =
        body
      const parsedRemitAmount = Math.round(Number(amount))
      if (
        !ntpnNumber ||
        !Number.isFinite(parsedRemitAmount) ||
        parsedRemitAmount <= 0
      ) {
        return NextResponse.json(
          { error: 'Nomor NTPN dan nominal setoran pajak wajib diisi' },
          { status: 400 }
        )
      }

      const updated = saveTaxConfigData({
        newRemittance: {
          periodLabel: periodLabel || 'Masa Pajak Berjalan',
          ntpnNumber: String(ntpnNumber).trim().toUpperCase(),
          billingCode: String(billingCode || '-').trim(),
          amount: Math.round(Number(amount)),
          taxTypes: Array.isArray(taxTypes) ? taxTypes : ['PPh 22 (0.5%)'],
          remittedBy: session.user.name || 'Super Admin',
          notes: notes || 'Disetorkan ke Kas Negara via e-Billing DJP',
        },
      })

      return NextResponse.json({
        success: true,
        message:
          'Bukti setoran pajak Negara (NTPN) berhasil dicatat ke buku kas pajak',
        remittances: updated.remittances,
      })
    }

    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  } catch (error) {
    console.error('[Tax API PATCH Error]:', error)
    return NextResponse.json(
      { error: 'Gagal memperbarui konfigurasi pajak' },
      { status: 500 }
    )
  }
}
