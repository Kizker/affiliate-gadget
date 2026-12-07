import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import prisma from '@/lib/db'

export async function GET(req: NextRequest) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  const token = req.nextUrl.searchParams.get('token')

  if (!token || typeof token !== 'string' || token.trim().length === 0) {
    return NextResponse.redirect(`${appUrl}/login?error=invalid_token`)
  }

  try {
    // Hash token to compare with database
    const tokenHash = crypto
      .createHash('sha256')
      .update(token.trim())
      .digest('hex')

    const verificationRecord = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    })

    if (!verificationRecord) {
      return NextResponse.redirect(`${appUrl}/login?error=invalid_token`)
    }

    // Check expiration
    if (verificationRecord.expiresAt < new Date()) {
      // Clean up expired token
      await prisma.emailVerificationToken.delete({
        where: { id: verificationRecord.id },
      })
      return NextResponse.redirect(`${appUrl}/login?error=token_expired`)
    }

    // Security: Only activate unverified CUSTOMER accounts; NEVER allow verify-email to bypass admin approval/ban for STORE_ADMIN/MITRA or disabled users
    const canActivateOnVerify =
      verificationRecord.user.role === 'CUSTOMER' &&
      verificationRecord.user.emailVerified === null

    await prisma.$transaction([
      prisma.user.update({
        where: { id: verificationRecord.userId },
        data: {
          emailVerified: new Date(),
          ...(canActivateOnVerify ? { isActive: true } : {}),
        },
      }),
      // Delete token once consumed (one-time use)
      prisma.emailVerificationToken.delete({
        where: { id: verificationRecord.id },
      }),
    ])

    return NextResponse.redirect(`${appUrl}/login?verified=true`)
  } catch (error) {
    console.error(
      '[Verify Email Error]',
      error instanceof Error ? error.message : 'Unknown error'
    )
    return NextResponse.redirect(`${appUrl}/login?error=verification_failed`)
  }
}
