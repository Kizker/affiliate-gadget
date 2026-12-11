import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { isAdminStaffRole } from '@/lib/dashboard-utils'
import {
  getTotalWithdrawn,
  getStoreWithdrawals,
} from '@/lib/store-withdrawal-store'
import {
  GATEWAY_FEE_PER_TRANSACTION,
  SUPERADMIN_HOLDING_STORE_IDS,
  SUPERADMIN_HOLDING_BANK_ACCOUNT,
} from '@/lib/finance-constants'
import { calculateRejectedReturnShareRatio } from '@/lib/order-return-utils'
import { resolveReturnShippingCosts } from '@/lib/shipping/return-shipping'
import {
  checkBankAccountCooldown,
  validateAccountNameMatch,
  checkWithdrawalRateLimit,
  WITHDRAWAL_RATE_LIMIT_PER_HOUR,
} from '@/lib/withdrawal-security'
import {
  dispatchOtp,
  normalizePhone,
  isValidIndonesianPhone,
} from '@/lib/notifications'
import { OtpPurpose, OtpChannel } from '@prisma/client'
import {
  getTaxConfigData,
  calculateActiveTaxesForOrder,
  OrderTaxLineItem,
} from '@/lib/tax/tax-config-store'

export async function POST(request: NextRequest) {
  try {
    const session = await auth()

    if (
      !session?.user ||
      (session.user.role !== 'STORE_ADMIN' &&
        session.user.role !== 'SUPER_ADMIN')
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    // 1. Rate Limiting Permintaan Penarikan
    const rateLimitCheck = checkWithdrawalRateLimit(session.user.id)
    if (!rateLimitCheck.allowed) {
      return NextResponse.json(
        {
          error: `Batas pengajuan penarikan dana tercapai (maksimal ${WITHDRAWAL_RATE_LIMIT_PER_HOUR} kali per jam). Silakan coba lagi dalam ${rateLimitCheck.retryAfterSeconds} detik.`,
          code: 'RATE_LIMIT_EXCEEDED',
          retryAfterSeconds: rateLimitCheck.retryAfterSeconds,
        },
        { status: 429 }
      )
    }

    const body = await request.json()
    const { amount, storeId: requestStoreId } = body

    const numericAmount = Number(amount)
    if (
      !Number.isFinite(numericAmount) ||
      isNaN(numericAmount) ||
      numericAmount < 100000
    ) {
      return NextResponse.json(
        {
          error: 'Nominal penarikan minimal Rp 100.000',
          code: 'INVALID_AMOUNT',
        },
        { status: 400 }
      )
    }

    const isStoreAdmin = session.user.role === 'STORE_ADMIN'
    const isHoldingWithdrawal =
      !isStoreAdmin &&
      (!requestStoreId ||
        SUPERADMIN_HOLDING_STORE_IDS.includes(requestStoreId as any))
    let storeId: string | undefined = undefined

    if (isStoreAdmin) {
      let userStoreId = (session.user as { storeId?: string }).storeId
      if (!userStoreId && session.user.id) {
        const dbUser = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { storeId: true },
        })
        userStoreId = dbUser?.storeId || undefined
      }
      if (!userStoreId) {
        return NextResponse.json(
          {
            error: 'Akun Admin Toko belum terikat dengan cabang manapun',
            code: 'STORE_NOT_FOUND',
          },
          { status: 403 }
        )
      }
      storeId = userStoreId
    } else if (isHoldingWithdrawal) {
      storeId = 'PLATFORM_COMMISSION'
    } else {
      storeId = requestStoreId || undefined
    }

    if (!storeId) {
      return NextResponse.json(
        { error: 'Toko cabang tidak ditemukan', code: 'STORE_NOT_FOUND' },
        { status: 404 }
      )
    }

    // Ambil info toko dan rekening bank (atau rekening Holding Superadmin)
    const store = isHoldingWithdrawal
      ? ({
          id: 'PLATFORM_COMMISSION',
          name: 'Kas Komisi Platform (Superadmin)',
          companyName: SUPERADMIN_HOLDING_BANK_ACCOUNT.companyName,
          phone: (session.user as any).phone || null,
          whatsapp: (session.user as any).phone || null,
          bankAccountUpdatedAt: null,
          isActive: true,
          bankAccounts: [
            {
              ...SUPERADMIN_HOLDING_BANK_ACCOUNT,
              storeId: 'PLATFORM_COMMISSION',
            },
          ],
        } as any)
      : await prisma.store.findUnique({
          where: { id: storeId },
          include: {
            bankAccounts: {
              orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
            },
          },
        })

    if (!store) {
      return NextResponse.json(
        { error: 'Data toko tidak ditemukan', code: 'STORE_NOT_FOUND' },
        { status: 404 }
      )
    }

    // Gerbang 1: Cooling-down Period 24 Jam
    const cooldownCheck = checkBankAccountCooldown(store.bankAccountUpdatedAt)
    if (cooldownCheck.isLocked) {
      return NextResponse.json(
        {
          error: `Penarikan terkunci cooling-down 24 jam. Sisa waktu: ${cooldownCheck.remainingHours} jam ${cooldownCheck.remainingMinutes} menit.`,
          code: 'COOLING_DOWN',
          remainingHours: cooldownCheck.remainingHours,
          remainingMinutes: cooldownCheck.remainingMinutes,
        },
        { status: 403 }
      )
    }

    // Gerbang 2: Validasi Rekening Bank PT
    const primaryBank =
      store.bankAccounts.find((b: any) => b.isPrimary) || store.bankAccounts[0]
    if (!primaryBank) {
      return NextResponse.json(
        {
          error:
            'Rekening bank penampungan PT belum didaftarkan pada profil cabang.',
          code: 'NO_BANK_ACCOUNT',
        },
        { status: 400 }
      )
    }

    const nameMatchCheck = validateAccountNameMatch(
      primaryBank.accountName,
      store.companyName || store.name
    )
    if (!nameMatchCheck.isValid) {
      return NextResponse.json(
        {
          error: `Nama pemilik rekening (${primaryBank.accountName}) tidak sesuai dengan nama badan usaha PT (${store.companyName || store.name}). Pencairan diblokir demi keamanan finansial.`,
          code: 'ACCOUNT_NAME_MISMATCH',
          similarityScore: nameMatchCheck.similarityScore,
        },
        { status: 403 }
      )
    }

    // Pengecekan Kecukupan Saldo Siap Cair (kecualikan dispute retur aktif & potong refund selesai,
    // serta lepas porsi dana barang yang pengajuan returnya ditolak REJECTED — 100% terpisah dari Kas Pajak)
    const completedOrders = await prisma.order.findMany({
      where: {
        AND: [
          {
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
          ...(!isHoldingWithdrawal
            ? [
                {
                  OR: [
                    { storeId: store.id },
                    { items: { some: { product: { storeId: store.id } } } },
                  ],
                },
              ]
            : []),
        ],
      },
      select: {
        status: true,
        subtotal: true,
        discountAmount: true,
        commissionAmount: true,
        commissionRate: true,
        shippingCost: true,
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
            returnTrackingNumber: true,
            returnShippingCost: true,
            replacementShippingCost: true,
          },
        },
      },
    })

    let eligibleOrderCount = 0
    const completedNetRevenue = completedOrders.reduce((sum, ord) => {
      const returns = Array.isArray((ord as any).returnRequests)
        ? ((ord as any).returnRequests as Array<{
            status: string
            type: string
            description?: string | null
            refundAmount?: number | null
          }>)
        : []
      const subtotalAfterDiscount = Math.max(
        0,
        (ord.subtotal || 0) - (ord.discountAmount || 0)
      )
      const commission = ord.commissionAmount || 0
      const orderTaxItems = (
        Array.isArray((ord as any).taxDetails) ? (ord as any).taxDetails : []
      ) as OrderTaxLineItem[]
      const orderTaxAmount = orderTaxItems.reduce(
        (acc, t) => acc + (t.amount || 0),
        0
      )

      const hasActiveReturn = returns.some((r) =>
        ['PENDING', 'IN_REVIEW', 'APPROVED'].includes(r.status)
      )

      const ordReturnShipping = returns.reduce(
        (acc, r) =>
          acc +
          resolveReturnShippingCosts(r, (ord as any).shippingCost)
            .totalShippingCost,
        0
      )

      if ((!ord.status || ord.status === 'COMPLETED') && !hasActiveReturn) {
        eligibleOrderCount += 1
        const completedRefunds = returns
          .filter((r) => r.status === 'COMPLETED' && r.type === 'REFUND')
          .reduce((acc, r) => acc + (Number(r.refundAmount) || 0), 0)

        if (isHoldingWithdrawal) {
          const refundedComm = Math.round(
            (completedRefunds * ((ord as any).commissionRate || 1.5)) / 100
          )
          return sum + Math.max(0, commission - refundedComm)
        }

        const net = Math.max(
          0,
          subtotalAfterDiscount -
            commission -
            orderTaxAmount -
            completedRefunds -
            ordReturnShipping
        )
        return sum + net
      }

      const rejShare = calculateRejectedReturnShareRatio({
        subtotal: ord.subtotal,
        items: (ord as any).items || [],
        returnRequests: returns,
      })
      if (rejShare.ratio <= 0) return sum

      if (isHoldingWithdrawal) {
        return sum + Math.round(commission * rejShare.ratio)
      }

      const netAfterGateway = Math.max(
        0,
        subtotalAfterDiscount -
          commission -
          orderTaxAmount -
          GATEWAY_FEE_PER_TRANSACTION
      )
      return sum + Math.round(netAfterGateway * rejShare.ratio)
    }, 0)

    const totalGatewayFee = isHoldingWithdrawal
      ? 0
      : eligibleOrderCount * GATEWAY_FEE_PER_TRANSACTION
    const totalWithdrawn = isHoldingWithdrawal
      ? (await getStoreWithdrawals())
          .filter(
            (w) =>
              SUPERADMIN_HOLDING_STORE_IDS.includes(w.storeId as any) &&
              w.status === 'SUCCESS'
          )
          .reduce((s, w) => s + w.amount, 0)
      : await getTotalWithdrawn(store.id)
    const availableBalance = Math.max(
      0,
      completedNetRevenue - totalGatewayFee - totalWithdrawn
    )

    if (numericAmount > availableBalance) {
      return NextResponse.json(
        {
          error: `Saldo siap cair tidak mencukupi (Tersedia: Rp ${availableBalance.toLocaleString('id-ID')}).`,
          code: 'INSUFFICIENT_BALANCE',
          availableBalance,
        },
        { status: 400 }
      )
    }

    // Security: NEVER accept client-supplied identifier for withdrawal OTP.
    // Always resolve authoritative contact from DB (user/store record).
    const actorUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { phone: true, email: true },
    })
    const targetPhone =
      store.whatsapp ||
      store.phone ||
      actorUser?.phone ||
      (session.user as any).phone ||
      ''

    let normalizedTarget = ''
    let chosenChannel: OtpChannel = 'WHATSAPP'

    if (targetPhone && !targetPhone.includes('@')) {
      normalizedTarget = normalizePhone(targetPhone)
      if (!isValidIndonesianPhone(normalizedTarget)) {
        normalizedTarget = ''
      }
    }

    // Fallback ke email jika nomor telepon tidak valid
    if (!normalizedTarget) {
      if (session.user.email) {
        normalizedTarget = session.user.email.toLowerCase()
        chosenChannel = 'EMAIL'
      } else {
        return NextResponse.json(
          {
            error:
              'Nomor WhatsApp atau email resmi tidak valid untuk pengiriman OTP 2FA.',
            code: 'INVALID_TARGET',
          },
          { status: 400 }
        )
      }
    }

    // Rate Limiting Pengiriman OTP (Maks 3x penarikan per hari)
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const attemptsCount = await prisma.otpToken.count({
      where: {
        identifier: normalizedTarget,
        createdAt: { gte: oneDayAgo },
        purpose: 'WITHDRAWAL' as any,
      },
    })

    if (attemptsCount >= 3) {
      return NextResponse.json(
        {
          error:
            'Batas permintaan OTP penarikan harian telah tercapai (maksimal 3 kali). Silakan coba lagi besok.',
          code: 'OTP_MAX_ATTEMPTS',
        },
        { status: 429 }
      )
    }

    // Kirimkan OTP Penarikan Resmi
    const dispatchResult = await dispatchOtp({
      identifier: normalizedTarget,
      purpose: 'WITHDRAWAL' as OtpPurpose,
      channel: chosenChannel,
      userId: session.user.id,
    })

    if (!dispatchResult.success) {
      return NextResponse.json(
        {
          error:
            dispatchResult.errorMessage ||
            'Gagal mengirim kode OTP verifikasi penarikan.',
          code: 'OTP_DISPATCH_FAILED',
        },
        { status: 500 }
      )
    }

    const expiresIn = parseInt(process.env.OTP_EXPIRE_SECONDS || '300', 10)
    const cooldownSeconds = parseInt(
      process.env.OTP_RESEND_COOLDOWN || '60',
      10
    )

    return NextResponse.json({
      success: true,
      message: `Kode OTP verifikasi penarikan berhasil dikirim ke ${chosenChannel === 'WHATSAPP' ? 'WhatsApp' : 'Email'}.`,
      expiresIn,
      cooldown: cooldownSeconds,
      channel: chosenChannel,
      target: normalizedTarget,
      devCode:
        process.env.NODE_ENV !== 'production' ? dispatchResult.code : undefined,
    })
  } catch (error: any) {
    console.error('[WITHDRAW_REQUEST_OTP_ERROR]:', error)
    return NextResponse.json(
      {
        error:
          error?.message ||
          'Terjadi kesalahan internal saat memproses permintaan OTP penarikan.',
        code: 'INTERNAL_ERROR',
      },
      { status: 500 }
    )
  }
}
