import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import {
  requestSuperadminStepUpOtp,
  confirmSuperadminStepUpOtp,
  checkSuperadminStepUp,
} from '@/lib/superadmin-stepup'

export const dynamic = 'force-dynamic'

/**
 * GET /api/admin/stepup: Periksa status otorisasi Step-Up Superadmin saat ini.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const check = await checkSuperadminStepUp(
      req,
      session.user.role,
      session.user.id
    )

    return NextResponse.json({
      authorized: check.allowed,
      maskedPhone: !check.allowed ? check.maskedPhone : undefined,
    })
  } catch (error: any) {
    console.error('[GET /api/admin/stepup Error]:', error)
    return NextResponse.json(
      { error: error?.message || 'Internal Server Error' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/admin/stepup:
 * - action: 'request' -> Kirim kode OTP WhatsApp via OpenWA ke nomor Superadmin
 * - action: 'verify'  -> Verifikasi kode OTP, set cookie httpOnly, dan kembalikan token
 */
export async function POST(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json(
        { error: 'Fitur otorisasi WhatsApp khusus untuk Superadmin' },
        { status: 403 }
      )
    }

    const body = await req.json().catch(() => ({}))
    const action = String(body.action || 'request').toLowerCase()

    if (action === 'request') {
      const result = await requestSuperadminStepUpOtp(session.user.id)
      if (!result.success) {
        return NextResponse.json(
          { error: result.error || 'Gagal mengirim OTP' },
          { status: 400 }
        )
      }
      return NextResponse.json({
        success: true,
        message: `Kode OTP verifikasi berhasil dikirim ke WhatsApp ${result.maskedPhone}`,
        maskedPhone: result.maskedPhone,
        expiresIn: result.expiresIn,
        cooldown: result.cooldown,
        devCode: result.devCode,
      })
    }

    if (action === 'verify') {
      const code = String(body.code || '').trim()
      if (!code) {
        return NextResponse.json(
          { error: 'Kode OTP wajib diisi' },
          { status: 400 }
        )
      }

      const verifyResult = await confirmSuperadminStepUpOtp(
        session.user.id,
        code
      )

      if (!verifyResult.success || !verifyResult.token) {
        return NextResponse.json(
          { error: verifyResult.error || 'Kode OTP salah atau kedaluwarsa' },
          { status: 400 }
        )
      }

      const response = NextResponse.json({
        success: true,
        message: 'Otorisasi Superadmin berhasil diverifikasi via WhatsApp',
        token: verifyResult.token,
        expiresIn: verifyResult.expiresIn,
      })

      // Set cookie httpOnly agar fetch dari browser otomatis membawa grant token
      response.cookies.set('ag_admin_stepup', verifyResult.token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: verifyResult.expiresIn || 600,
      })

      return response
    }

    return NextResponse.json(
      { error: 'Aksi tidak dikenali (request / verify)' },
      { status: 400 }
    )
  } catch (error: any) {
    console.error('[POST /api/admin/stepup Error]:', error)
    return NextResponse.json(
      { error: error?.message || 'Internal Server Error' },
      { status: 500 }
    )
  }
}
