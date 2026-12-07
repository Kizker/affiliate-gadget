import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import {
  createAndSendWhatsAppOtp,
  verifyWhatsAppOtp,
} from '@/lib/two-factor-store'
import { normalizeToLocalPhone } from '@/lib/utils'

// GET - Retrieve full user profile
export async function GET() {
  try {
    const session = await auth()
    const userId = session?.user?.id
    const userEmail = session?.user?.email

    if (!userId && !userEmail) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const user = await prisma.user.findFirst({
      where: userId ? { id: userId } : { email: userEmail! },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        emailVerified: true,
        image: true,
        phone: true,
        phoneVerified: true,
        gender: true,
        birthDate: true,
        bio: true,
        address: true,
        city: true,
        province: true,
        postalCode: true,
        createdAt: true,
        technician: {
          select: {
            bio: true,
            experience: true,
            specialties: true,
            isAvailable: true,
          },
        },
      },
    })

    if (!user) {
      return NextResponse.json(
        { error: 'User tidak ditemukan' },
        { status: 404 }
      )
    }

    return NextResponse.json({ user })
  } catch (error) {
    console.error('Error fetching profile:', error)
    return NextResponse.json(
      { error: 'Gagal memuat profil pengguna' },
      { status: 500 }
    )
  }
}

// PATCH - Update buyer profile data
export async function PATCH(request: NextRequest) {
  try {
    const session = await auth()
    const currentUserId = session?.user?.id
    const currentUserEmail = session?.user?.email

    if (!currentUserId && !currentUserEmail) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Find current user from DB
    const existingSelf = await prisma.user.findFirst({
      where: currentUserId
        ? { id: currentUserId }
        : { email: currentUserEmail! },
    })

    if (!existingSelf) {
      return NextResponse.json(
        { error: 'User tidak ditemukan di database' },
        { status: 404 }
      )
    }

    const body = await request.json()
    const {
      name,
      username,
      email,
      phone,
      gender,
      birthDate,
      bio,
      experience,
      specialties,
      isAvailable,
      action,
      otp,
    } = body

    // 1. Deteksi perubahan penting (Email atau Nomor Telepon)
    const cleanEmail =
      typeof email === 'string' && email.trim()
        ? email.trim().toLowerCase()
        : undefined
    const isChangingEmail = Boolean(
      cleanEmail && cleanEmail !== existingSelf.email.toLowerCase()
    )

    // Clean phone (normalize to local 08xxxx format)
    const rawCleanPhone =
      phone !== undefined
        ? (typeof phone === 'string' ? phone.trim() : null) || null
        : undefined
    const cleanPhone =
      rawCleanPhone !== undefined
        ? rawCleanPhone
          ? normalizeToLocalPhone(rawCleanPhone) || rawCleanPhone
          : null
        : undefined
    const existingNormalizedPhone = existingSelf.phone
      ? normalizeToLocalPhone(existingSelf.phone) || existingSelf.phone.trim()
      : null

    const isAddingNewPhone = Boolean(cleanPhone) && !existingNormalizedPhone
    const isChangingExistingPhone =
      Boolean(existingNormalizedPhone) &&
      cleanPhone !== undefined &&
      cleanPhone !== existingNormalizedPhone
    const isChangingPhone = isAddingNewPhone || isChangingExistingPhone
    const requiresSensitiveOtp = isChangingEmail || isChangingPhone

    // 2. Validasi perubahan penting (Email / Nomor Telepon) & Wajib OTP WhatsApp
    //    Perubahan biasa (nama, username, gender, tanggal lahir, bio) TIDAK memerlukan OTP.
    if (requiresSensitiveOtp) {
      if (isChangingEmail && cleanEmail) {
        const duplicateEmail = await prisma.user.findFirst({
          where: {
            email: cleanEmail,
            id: { not: existingSelf.id },
          },
        })

        if (duplicateEmail) {
          return NextResponse.json(
            { error: 'Alamat email sudah digunakan oleh akun lain' },
            { status: 400 }
          )
        }
      }

      if (isChangingPhone && cleanPhone) {
        const duplicatePhone = await prisma.user.findFirst({
          where: {
            OR: [{ phone: cleanPhone }, { phone: rawCleanPhone || cleanPhone }],
            id: { not: existingSelf.id },
          },
        })

        if (duplicatePhone) {
          return NextResponse.json(
            { error: 'Nomor telepon sudah digunakan oleh akun lain' },
            { status: 400 }
          )
        }
      }

      // Target nomor WhatsApp untuk OTP:
      // - Jika tambah/ganti nomor HP -> kirim ke nomor HP baru untuk memverifikasi kepemilikan nomor
      // - Jika ganti email saja atau hapus nomor HP -> kirim ke nomor HP terdaftar saat ini
      const targetPhone =
        isChangingPhone && cleanPhone
          ? cleanPhone
          : existingNormalizedPhone || cleanPhone

      if (!targetPhone || targetPhone.trim().length < 8) {
        return NextResponse.json(
          {
            error:
              'Nomor WhatsApp aktif diperlukan untuk menerima kode verifikasi OTP sebelum mengubah email atau nomor telepon.',
          },
          { status: 400 }
        )
      }

      const storeOtpPurpose = isChangingPhone ? 'CHANGE_PHONE' : 'CHANGE_EMAIL'
      const uiOtpPurpose = isAddingNewPhone
        ? 'ADD_PHONE'
        : isChangingPhone
          ? 'CHANGE_PHONE'
          : 'CHANGE_EMAIL'

      const isRequestingOtp =
        action === 'request-email-otp' ||
        action === 'request-phone-otp' ||
        action === 'request-otp'

      // Jika belum menyertakan OTP valid -> kirim OTP ke WhatsApp (awaited) dan STOP (JANGAN simpan ke DB!)
      if (isRequestingOtp || !otp || String(otp).trim() === '') {
        const otpData = await createAndSendWhatsAppOtp(
          existingSelf.id,
          targetPhone,
          storeOtpPurpose
        )

        if (!otpData.sent) {
          return NextResponse.json(
            {
              error: `Gagal mengirim kode OTP ke WhatsApp (${otpData.errorMessage || 'layanan WhatsApp tidak tersedia'}). Perubahan profil belum disimpan.`,
              whatsappFailed: true,
            },
            { status: 502 }
          )
        }

        const masked = targetPhone.replace(/(\d{4})\d+(\d{3})/, '$1****$2')

        return NextResponse.json({
          requiresOtp: true,
          otpPurpose: uiOtpPurpose,
          message:
            isChangingEmail && isChangingPhone
              ? 'Verifikasi OTP WhatsApp diperlukan untuk mengubah email dan nomor telepon'
              : isAddingNewPhone
                ? 'Verifikasi OTP WhatsApp diperlukan untuk menambahkan nomor telepon'
                : isChangingPhone
                  ? 'Verifikasi OTP WhatsApp diperlukan untuk mengubah nomor telepon'
                  : 'Verifikasi OTP WhatsApp diperlukan untuk mengubah alamat email',
          phone: targetPhone,
          maskedPhone: masked,
          otpPreview:
            process.env.NODE_ENV !== 'production' ? otpData.code : undefined,
          expiresInSeconds: otpData.expiresInSeconds,
        })
      }

      // Verifikasi ketat kode OTP sebelum menyentuh database
      const verifyRes = verifyWhatsAppOtp(
        existingSelf.id,
        String(otp).trim(),
        storeOtpPurpose
      )
      if (!verifyRes.success) {
        return NextResponse.json(
          {
            error:
              verifyRes.error ||
              'Kode OTP WhatsApp tidak cocok atau kedaluwarsa. Perubahan profil belum disimpan.',
          },
          { status: 400 }
        )
      }
    }

    // Validate username uniqueness if provided
    let cleanUsername: string | null = null
    if (username !== undefined) {
      const raw =
        typeof username === 'string'
          ? username.trim().toLowerCase().replace(/^@+/, '')
          : ''
      cleanUsername = raw || null

      if (cleanUsername) {
        const duplicateUsername = await prisma.user.findFirst({
          where: {
            username: cleanUsername,
            id: { not: existingSelf.id },
          },
        })

        if (duplicateUsername) {
          return NextResponse.json(
            {
              error:
                'Username @' +
                cleanUsername +
                ' sudah digunakan, silakan pilih yang lain',
            },
            { status: 400 }
          )
        }
      }
    }

    // Parse birthDate defensively
    let parsedBirthDate: Date | null | undefined = undefined
    if (birthDate !== undefined) {
      if (
        !birthDate ||
        typeof birthDate !== 'string' ||
        birthDate.trim() === ''
      ) {
        parsedBirthDate = null
      } else {
        const d = new Date(birthDate)
        parsedBirthDate = isNaN(d.getTime()) ? null : d
      }
    }

    // Clean gender
    const cleanGender =
      gender !== undefined
        ? (typeof gender === 'string' ? gender.trim() : null) || null
        : undefined

    // Clean bio
    const cleanBio =
      bio !== undefined
        ? (typeof bio === 'string' ? bio.trim() : null) || null
        : undefined

    // Clean name
    const cleanName =
      name !== undefined
        ? (typeof name === 'string' ? name.trim() : null) || null
        : undefined

    // Build safe update payload
    const updatePayload: Record<string, any> = {
      ...(cleanName !== undefined && { name: cleanName }),
      ...(cleanUsername !== undefined && { username: cleanUsername }),
      ...(cleanEmail && {
        email: cleanEmail,
        ...(isChangingEmail ? { emailVerified: new Date() } : {}),
      }),
      ...(cleanPhone !== undefined && {
        phone: cleanPhone,
        ...(isAddingNewPhone || (isChangingExistingPhone && cleanPhone)
          ? { phoneVerified: new Date() }
          : !cleanPhone
            ? { phoneVerified: null }
            : {}),
      }),
      ...(cleanGender !== undefined && { gender: cleanGender }),
      ...(parsedBirthDate !== undefined && { birthDate: parsedBirthDate }),
      ...(cleanBio !== undefined && { bio: cleanBio }),
    }

    // Update user in DB with explicit safe select (NEVER expose password hash!)
    const safeUserSelect = {
      id: true,
      name: true,
      username: true,
      email: true,
      emailVerified: true,
      phone: true,
      phoneVerified: true,
      gender: true,
      birthDate: true,
      bio: true,
      image: true,
      role: true,
      createdAt: true,
      updatedAt: true,
    }
    let updatedUser
    try {
      updatedUser = await prisma.user.update({
        where: { id: existingSelf.id },
        data: updatePayload,
        select: safeUserSelect,
      })
    } catch (updateErr: any) {
      const errMsg = String(updateErr?.message || '')
      if (updatePayload.phoneVerified) {
        const fallbackPayload = { ...updatePayload }
        delete fallbackPayload.phoneVerified
        const fallbackSelect = { ...safeUserSelect }
        delete (fallbackSelect as any).phoneVerified
        updatedUser = await prisma.user.update({
          where: { id: existingSelf.id },
          data: fallbackPayload,
          select: fallbackSelect,
        })
      } else {
        console.error('Prisma user.update failed:', errMsg)
        throw new Error(
          'Gagal memperbarui data profil ke database. Silakan coba sesaat lagi.'
        )
      }
    }

    // Update technician if exists
    const technician = await prisma.technician.findUnique({
      where: { userId: existingSelf.id },
    })

    if (technician) {
      await prisma.technician.update({
        where: { userId: existingSelf.id },
        data: {
          ...(bio !== undefined && { bio: cleanBio || undefined }),
          ...(experience !== undefined && {
            experience: parseInt(experience) || 0,
          }),
          ...(specialties !== undefined && { specialties }),
          ...(isAvailable !== undefined && {
            isAvailable: Boolean(isAvailable),
          }),
        },
      })
    }

    return NextResponse.json({
      success: true,
      message: 'Profil biodata berhasil diperbarui',
      user: updatedUser,
    })
  } catch (error) {
    console.error('Error updating profile in PATCH /api/user/profile:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Gagal memperbarui profil pengguna',
      },
      { status: 500 }
    )
  }
}
