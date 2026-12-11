import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { getRedis } from '@/lib/redis'
import { isAdminStaffRole } from '@/lib/dashboard-utils'

// In-process per-store mutex fallback (complementing Redis NX distributed lock)
const activeWithdrawalLocks = new Set<string>()
import {
  createStoreWithdrawal,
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
  validateOtpRecord,
  consumeOtpRecord,
  sendEmail,
  withdrawalConfirmationEmailTemplate,
  withdrawalSecurityAlertEmailTemplate,
  normalizePhone,
} from '@/lib/notifications'
import { createIrisPayout } from '@/lib/midtrans-iris'
import {
  getTaxConfigData,
  calculateActiveTaxesForOrder,
  OrderTaxLineItem,
} from '@/lib/tax/tax-config-store'

async function safeCreateAuditLog(data: any) {
  try {
    await prisma.auditLog.create({ data })
  } catch (err) {
    console.warn('[AuditLog] Non-critical audit log failure:', err)
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth()

    if (!session?.user || !isAdminStaffRole(session.user.role)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Task 7.1: Rate Limiting Permintaan Penarikan (Maksimal 5x / jam per userId)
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
    const { amount, storeId: requestStoreId, otpCode } = body

    const numericAmount = Number(amount)
    if (
      !Number.isFinite(numericAmount) ||
      isNaN(numericAmount) ||
      numericAmount < 100000
    ) {
      return NextResponse.json(
        { error: 'Nominal penarikan minimal Rp 100.000' },
        { status: 400 }
      )
    }

    // Only STORE_ADMIN (for their own store) or SUPER_ADMIN can execute withdrawals
    if (
      session.user.role !== 'STORE_ADMIN' &&
      session.user.role !== 'SUPER_ADMIN'
    ) {
      return NextResponse.json(
        {
          error:
            'Akses ditolak: Hanya Admin Toko Cabang atau Superadmin yang dapat mengajukan penarikan dana',
        },
        { status: 403 }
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
        const u = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { storeId: true },
        })
        userStoreId = u?.storeId || undefined
      }

      if (!userStoreId) {
        return NextResponse.json(
          { error: 'Akun Admin Toko belum terikat dengan cabang manapun' },
          { status: 403 }
        )
      }

      // IDOR Protection: Store Admin is strictly bound to their own store
      storeId = userStoreId
    } else if (isHoldingWithdrawal) {
      storeId = 'PLATFORM_COMMISSION'
    } else {
      // Superadmin explicitly specified a branch store
      storeId = requestStoreId || undefined
    }

    if (!storeId) {
      return NextResponse.json(
        { error: 'Toko cabang tidak ditemukan' },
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
        { error: 'Data toko tidak ditemukan' },
        { status: 404 }
      )
    }

    // Acquire per-store distributed lock (Redis NX + in-process mutex) to prevent TOCTOU double-withdrawal
    const lockKey = `lock:withdraw:${store.id}`
    if (activeWithdrawalLocks.has(lockKey)) {
      return NextResponse.json(
        {
          error:
            'Penarikan saldo untuk toko ini sedang diproses. Mohon tunggu beberapa detik.',
          code: 'WITHDRAWAL_IN_PROGRESS',
        },
        { status: 409 }
      )
    }
    activeWithdrawalLocks.add(lockKey)

    let redisLockAcquired = false
    let redisClient: Awaited<ReturnType<typeof getRedis>> = null
    try {
      redisClient = await getRedis()
      if (redisClient && redisClient.isOpen) {
        const setRes = await redisClient.set(lockKey, session.user.id, {
          NX: true,
          PX: 30000,
        })
        if (!setRes) {
          activeWithdrawalLocks.delete(lockKey)
          return NextResponse.json(
            {
              error:
                'Penarikan saldo untuk toko ini sedang diproses oleh permintaan lain. Mohon tunggu.',
              code: 'WITHDRAWAL_IN_PROGRESS',
            },
            { status: 409 }
          )
        }
        redisLockAcquired = true
      }
    } catch {
      // Fallback safely to in-process mutex if Redis unavailable
    }

    try {
      // Hitung saldo siap cair saat ini (kecualikan dispute retur aktif & potong refund selesai,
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

        // Order masih di escrow (misal keranjang multi-item), tapi ada unit yang returnya ditolak REJECTED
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

      const totalWithdrawn = isHoldingWithdrawal
        ? (await getStoreWithdrawals())
            .filter(
              (w) =>
                SUPERADMIN_HOLDING_STORE_IDS.includes(w.storeId as any) &&
                w.status === 'SUCCESS'
            )
            .reduce((s, w) => s + w.amount, 0)
        : await getTotalWithdrawn(store.id)
      const totalGatewayFee = isHoldingWithdrawal
        ? 0
        : eligibleOrderCount * GATEWAY_FEE_PER_TRANSACTION
      const availableBalance = Math.max(
        0,
        completedNetRevenue - totalWithdrawn - totalGatewayFee
      )

      if (numericAmount > availableBalance) {
        return NextResponse.json(
          {
            error: `Saldo siap cair tidak mencukupi (Tersedia: Rp ${availableBalance.toLocaleString('id-ID')})`,
            code: 'INSUFFICIENT_BALANCE',
          },
          { status: 400 }
        )
      }

      // GATE 1: Cooling-down Period 24 Jam setelah perubahan rekening bank (Task 2.2)
      const storeBankAccountUpdatedAt = (store as any).bankAccountUpdatedAt as
        | Date
        | null
        | undefined
      const cooldownStatus = checkBankAccountCooldown(storeBankAccountUpdatedAt)
      if (cooldownStatus.isLocked) {
        await safeCreateAuditLog({
          userId: session.user.id,
          action: 'WITHDRAWAL_BLOCKED_COOLDOWN',
          entityType: 'StoreWithdrawal',
          entityId: store.id,
          details: {
            storeId: store.id,
            amount: numericAmount,
            bankAccountUpdatedAt: storeBankAccountUpdatedAt
              ? new Date(storeBankAccountUpdatedAt).toISOString()
              : null,
            cooldownStatus: { ...cooldownStatus },
          } as any,
        })

        return NextResponse.json(
          {
            error: `Penarikan saldo dikunci sementara demi keamanan karena terdeteksi perubahan rekening bank dalam kurun waktu 24 jam terakhir. Sisa waktu penguncian: ${cooldownStatus.remainingHours} jam ${cooldownStatus.remainingMinutes} menit.`,
            code: 'COOLING_DOWN',
            cooldownStatus,
          },
          { status: 403 }
        )
      }

      const primaryBank =
        store.bankAccounts.find((b: any) => b.isPrimary) ||
        store.bankAccounts[0]

      if (!primaryBank || !primaryBank.accountNumber) {
        return NextResponse.json(
          {
            error:
              'Rekening bank penampungan PT belum didaftarkan pada profil cabang.',
            code: 'NO_BANK_ACCOUNT',
          },
          { status: 400 }
        )
      }

      // GATE 2: Validasi Kesesuaian Nama Pemilik Rekening vs Badan Hukum PT (Task 3.1 & 3.2)
      const nameValidation = validateAccountNameMatch(
        primaryBank.accountName,
        store.companyName
      )

      if (!nameValidation.isValid) {
        await safeCreateAuditLog({
          userId: session.user.id,
          action: 'WITHDRAWAL_BLOCKED_NAME_MISMATCH',
          entityType: 'StoreWithdrawal',
          entityId: store.id,
          details: {
            storeId: store.id,
            amount: numericAmount,
            bankName: primaryBank.bankName,
            accountNumber: primaryBank.accountNumber,
            accountName: primaryBank.accountName,
            companyName: store.companyName,
            similarityScore: nameValidation.similarityScore,
            reason: nameValidation.reason,
          },
        })

        return NextResponse.json(
          {
            error: nameValidation.reason,
            code: 'ACCOUNT_NAME_MISMATCH',
            similarityScore: nameValidation.similarityScore,
          },
          { status: 400 }
        )
      }

      // GATE 3: Tantangan Verifikasi OTP / 2FA (Task 4.2)
      if (
        !otpCode ||
        typeof otpCode !== 'string' ||
        otpCode.trim().length !== 6
      ) {
        return NextResponse.json(
          {
            error:
              'Kode OTP 6 digit wajib disertakan untuk verifikasi penarikan dana.',
            code: 'OTP_REQUIRED',
          },
          { status: 400 }
        )
      }

      // Security: NEVER accept client-supplied identifier for OTP verification.
      // Only check authoritative store/user contacts from database/session.
      const candidates: string[] = []
      if (store.whatsapp) {
        candidates.push(normalizePhone(store.whatsapp))
        candidates.push(store.whatsapp)
      }
      if (store.phone) {
        candidates.push(normalizePhone(store.phone))
        candidates.push(store.phone)
      }
      const userPhone = (session.user as { phone?: string }).phone
      if (userPhone) {
        candidates.push(normalizePhone(userPhone))
        candidates.push(userPhone)
      }
      if (session.user.email) {
        candidates.push(session.user.email.toLowerCase())
      }

      const uniqueCandidates = Array.from(new Set(candidates))

      if (uniqueCandidates.length === 0) {
        return NextResponse.json(
          {
            error:
              'Kontak pengguna (nomor WhatsApp/telepon/email) tidak ditemukan untuk validasi OTP.',
            code: 'IDENTIFIER_NOT_FOUND',
          },
          { status: 400 }
        )
      }

      // Cek validasi OTP di database untuk kandidat identifier
      let otpValidation: Awaited<ReturnType<typeof validateOtpRecord>> = {
        valid: false,
        error: 'NOT_FOUND',
        attemptsLeft: 0,
        otpToken: undefined,
      }

      for (const cand of uniqueCandidates) {
        const val = await validateOtpRecord({
          identifier: cand,
          code: otpCode.trim(),
          purpose: 'WITHDRAWAL' as any,
        })
        if (val.valid) {
          otpValidation = val
          break
        } else {
          otpValidation = val
        }
      }

      if (!otpValidation.valid) {
        await safeCreateAuditLog({
          userId: session.user.id,
          action: 'WITHDRAWAL_FAILED_OTP',
          entityType: 'StoreWithdrawal',
          entityId: store.id,
          details: {
            storeId: store.id,
            amount: numericAmount,
            error: otpValidation.error,
            attemptsLeft: otpValidation.attemptsLeft,
          },
        })

        if (otpValidation.error === 'MAX_ATTEMPTS_EXCEEDED') {
          // Task 7.4: Kirim email peringatan keamanan jika OTP salah 3 kali
          if (session.user.email) {
            sendEmail(
              session.user.email,
              `⚠️ Peringatan Keamanan: Percobaan Penarikan Saldo Diblokir — ${store.name}`,
              withdrawalSecurityAlertEmailTemplate({
                storeName: store.name,
                userName: session.user.name || session.user.email,
                reason:
                  'Batas percobaan salah kode OTP penarikan terlampaui (3 kali berturut-turut). Akun dikunci dari pengajuan penarikan dana.',
                attempts: 3,
                time: new Date().toLocaleString('id-ID'),
              })
            ).catch((err) =>
              console.error('[WITHDRAWAL_ALERT_EMAIL_ERROR]:', err)
            )
          }

          return NextResponse.json(
            {
              error:
                'Kode OTP diblokir karena melebihi 3 kali batas kesalahan. Silakan minta kode OTP baru.',
              code: 'OTP_BLOCKED',
            },
            { status: 429 }
          )
        }

        if (otpValidation.error === 'EXPIRED') {
          return NextResponse.json(
            {
              error:
                'Kode OTP telah kedaluwarsa (berlaku 5 menit). Silakan minta kode OTP baru.',
              code: 'OTP_EXPIRED',
            },
            { status: 400 }
          )
        }

        if (otpValidation.error === 'NOT_FOUND') {
          return NextResponse.json(
            {
              error:
                'Kode OTP tidak ditemukan atau sudah digunakan. Silakan minta kode OTP baru.',
              code: 'OTP_NOT_FOUND',
            },
            { status: 400 }
          )
        }

        return NextResponse.json(
          {
            error: `Kode OTP salah. Sisa kesempatan percobaan: ${otpValidation.attemptsLeft ?? 0} kali.`,
            code: 'OTP_INVALID',
            attemptsLeft: otpValidation.attemptsLeft,
          },
          { status: 400 }
        )
      }

      // Tandai OTP telah digunakan
      if (otpValidation.otpToken) {
        await consumeOtpRecord(otpValidation.otpToken.id)
      }

      // Buat record withdrawal setelah semua gerbang keamanan lolos
      const withdrawal = await createStoreWithdrawal({
        storeId: store.id,
        storeName: store.name,
        companyName: store.companyName,
        bankName: primaryBank.bankName,
        accountNumber: primaryBank.accountNumber,
        accountName: primaryBank.accountName,
        amount: numericAmount,
        status: 'SUCCESS',
        requestedBy: session.user.name || session.user.email || 'Admin Toko',
      })

      // Eksekusi Payout ke Midtrans Iris (Disbursement API)
      const irisPayout = await createIrisPayout({
        referenceNo: withdrawal.refNumber,
        beneficiaryName: primaryBank.accountName || store.companyName,
        beneficiaryAccount: primaryBank.accountNumber,
        beneficiaryBank: primaryBank.bankName,
        beneficiaryEmail: session.user.email || 'finance@affiliategadget.id',
        amount: numericAmount,
        notes: `Pencairan Saldo ${store.name} - Ref #${withdrawal.refNumber}`,
      })

      // Audit log sukses (Task 7.2)
      await safeCreateAuditLog({
        userId: session.user.id,
        action: 'WITHDRAWAL_SUCCESS',
        entityType: 'StoreWithdrawal',
        entityId: withdrawal.id,
        details: {
          storeId: store.id,
          amount: numericAmount,
          bankName: primaryBank.bankName,
          accountNumber: primaryBank.accountNumber,
          accountName: primaryBank.accountName,
          refNumber: withdrawal.refNumber,
          irisMode: irisPayout.mode,
          irisStatus: irisPayout.status,
        },
      })

      // Task 7.3: Kirim email konfirmasi pencairan dana non-blocking
      if (session.user.email) {
        sendEmail(
          session.user.email,
          `Bukti Penarikan Saldo — Ref #${withdrawal.refNumber}`,
          withdrawalConfirmationEmailTemplate({
            storeName: store.name,
            companyName: store.companyName,
            amount: numericAmount,
            bankName: primaryBank.bankName,
            accountNumber: primaryBank.accountNumber,
            accountName: primaryBank.accountName,
            refNumber: withdrawal.refNumber,
            date: new Date().toLocaleString('id-ID'),
          })
        ).catch((err) =>
          console.error('[WITHDRAWAL_CONFIRM_EMAIL_ERROR]:', err)
        )
      }

      return NextResponse.json({
        success: true,
        data: {
          ...withdrawal,
          iris: {
            mode: irisPayout.mode,
            status: irisPayout.status,
            message: irisPayout.message,
          },
        },
        message: `Pencairan dana sebesar Rp ${numericAmount.toLocaleString('id-ID')} berhasil diproses ke ${primaryBank.bankName} ${primaryBank.accountNumber}.`,
      })
    } finally {
      activeWithdrawalLocks.delete(lockKey)
      if (redisLockAcquired && redisClient && redisClient.isOpen) {
        await redisClient.del(lockKey).catch(() => {})
      }
    }
  } catch (error: any) {
    console.error('[WITHDRAWAL_FATAL_ERROR]:', error)
    return NextResponse.json(
      {
        error: 'Internal server error while processing withdrawal',
        code: 'INTERNAL_ERROR',
      },
      { status: 500 }
    )
  }
}
