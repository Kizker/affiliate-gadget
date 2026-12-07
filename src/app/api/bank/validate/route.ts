import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { verifyIndonesianBankAccount } from '@/lib/bank-validation'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Security: Prevent Midtrans Iris quota abuse & Indonesian bank PII harvesting
    const [minRl, dayRl] = await Promise.all([
      checkRateLimit(`bank-val:min:${session.user.id}`, 5, 60),
      checkRateLimit(`bank-val:day:${session.user.id}`, 20, 86400),
    ])
    if (!minRl.success || !dayRl.success) {
      return NextResponse.json(
        {
          error:
            'Terlalu banyak permintaan validasi rekening bank. Silakan coba lagi nanti.',
        },
        { status: 429 }
      )
    }

    const body = await req.json()
    const { bankName, accountNumber, accountName } = body

    const result = await verifyIndonesianBankAccount({
      bankName: String(bankName || 'Bank Mandiri'),
      accountNumber: String(accountNumber || ''),
      inputAccountName: accountName ? String(accountName) : undefined,
    })

    if (!result.valid) {
      return NextResponse.json(
        {
          success: false,
          valid: false,
          error: result.message,
          result,
        },
        { status: 400 }
      )
    }

    return NextResponse.json({
      success: true,
      valid: true,
      result,
    })
  } catch (error) {
    console.error('[POST /api/bank/validate Error]:', error)
    return NextResponse.json(
      { error: 'Gagal memvalidasi nomor rekening bank.' },
      { status: 500 }
    )
  }
}
