import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import bcrypt from 'bcryptjs'

import { isAdminStaffRole } from '@/lib/dashboard-utils'
import { normalizeToLocalPhone } from '@/lib/utils'
import {
  createAndSendWhatsAppOtp,
  verifyWhatsAppOtp,
} from '@/lib/two-factor-store'

// GET - Fetch admin & store profile
export async function GET() {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Check if user is admin or staff
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        phone: true,
        role: true,
        storeId: true,
        store: {
          select: {
            id: true,
            name: true,
            slug: true,
            companyName: true,
            tagline: true,
            description: true,
            logo: true,
            banner: true,
            taxId: true,
            address: true,
            city: true,
            province: true,
            postalCode: true,
            phone: true,
            whatsapp: true,
            bankAccounts: true,
            schedules: true,
          } as any,
        },
      },
    })

    if (!user || !isAdminStaffRole(user.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const userStore = (user as any).store
    let enrichedStore = userStore
      ? {
          ...userStore,
          isPkp: userStore.isPkp ?? true,
          vatRate: userStore.vatRate ?? 11.0,
          kppName: userStore.kppName ?? 'KPP Pratama Terdaftar',
          taxType: userStore.taxType ?? 'INCLUSIVE',
        }
      : null

    // Jika store admin belum terhubung ke toko, cek data storeApplication untuk prefill form
    if (
      !enrichedStore &&
      (user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES')
    ) {
      const storeByEmail = await prisma.store.findFirst({
        where: { email: user.email },
        include: { bankAccounts: true, schedules: true },
      })
      if (storeByEmail) {
        enrichedStore = {
          ...storeByEmail,
          isPkp: storeByEmail.isPkp ?? true,
          vatRate: storeByEmail.vatRate ?? 11.0,
          kppName: storeByEmail.kppName ?? 'KPP Pratama Terdaftar',
          taxType: storeByEmail.taxType ?? 'INCLUSIVE',
        }
        await prisma.user
          .update({
            where: { id: user.id },
            data: { storeId: storeByEmail.id },
          })
          .catch(() => {})
      } else {
        const app = await (prisma as any).storeApplication.findFirst({
          where: { userId: user.id },
        })
        if (app) {
          enrichedStore = {
            id: '',
            name: app.storeName || '',
            slug: '',
            companyName: app.companyName || '',
            tagline: '',
            description: '',
            logo: '',
            banner: '',
            taxId: app.taxId || '',
            address: app.address || '',
            city: app.city || 'Tangerang',
            province: app.province || 'Banten',
            postalCode: app.postalCode || '',
            phone: app.phone || '',
            whatsapp: app.phone || '',
            bankAccounts:
              app.bankName && app.accountNumber
                ? [
                    {
                      id: 'temp-bank',
                      bankName: app.bankName,
                      accountNumber: app.accountNumber,
                      accountName: app.accountName || app.companyName,
                      isPrimary: true,
                    },
                  ]
                : [],
            schedules: [],
            isPkp: true,
            vatRate: 11.0,
            kppName: 'KPP Pratama Terdaftar',
            taxType: 'INCLUSIVE',
            isNewlyAppointed: true,
          }
        }
      }
    }

    if (
      enrichedStore &&
      user.storeId &&
      typeof (prisma as any).$queryRawUnsafe === 'function'
    ) {
      try {
        const rawStoreCols: any[] = await prisma.$queryRawUnsafe(
          `SELECT "heroImage", "heroMobileImage", "heroTitle", "heroSubtitle", "heroDescription", "heroProductId", "campaignKicker", "campaignTitle", "campaignSubtitle", "campaignDescription", "campaignProductId", "secondaryBanner", "secondaryBannerTitle", "secondaryBannerDesc" FROM stores WHERE id = $1`,
          user.storeId
        )
        if (rawStoreCols?.[0]) {
          Object.assign(enrichedStore, rawStoreCols[0])
        }
      } catch (rawErr) {
        console.warn('Raw visual fields query warning:', rawErr)
      }
    }

    let storeProducts: any[] = []
    if (user.storeId) {
      try {
        storeProducts = await prisma.product.findMany({
          where: { storeId: user.storeId, isActive: true },
          select: {
            id: true,
            name: true,
            price: true,
            brand: true,
            images: true,
            stock: true,
          },
          orderBy: { name: 'asc' },
        })
      } catch (prodErr) {
        console.warn('Store products fetch warning:', prodErr)
      }
    }

    return NextResponse.json({
      user,
      store: enrichedStore,
      products: storeProducts,
    })
  } catch (error) {
    console.error('Error fetching admin profile:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// PATCH - Update admin & store profile
export async function PATCH(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Check if user is admin or staff
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        role: true,
        email: true,
        phone: true,
        storeId: true,
        isActive: true,
      },
    })

    if (!user || !isAdminStaffRole(user.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    // Security (CRIT-01): Block unapproved/inactive pending STORE_ADMIN applicants from mutating/creating stores
    if (!user.isActive) {
      return NextResponse.json(
        { error: 'Akun Anda belum diaktifkan oleh Superadmin' },
        { status: 403 }
      )
    }

    const body = await request.json()
    const {
      name,
      phone,
      image,
      email,
      currentPassword,
      newPassword,
      storeData,
      action,
      otp,
    } = body

    // Sanitasi dan deteksi perubahan email
    const cleanEmail =
      typeof email === 'string' && email.trim().length > 0
        ? email.trim().toLowerCase()
        : undefined
    const isChangingEmail = Boolean(
      cleanEmail && cleanEmail !== user.email?.toLowerCase()
    )

    // Sanitasi dan deteksi perubahan nomor telepon
    const rawPhone =
      typeof phone === 'string' && phone.trim().length > 0 ? phone.trim() : null
    const cleanPhone = rawPhone
      ? normalizeToLocalPhone(rawPhone) || rawPhone
      : null
    const existingNormalizedPhone = user.phone
      ? normalizeToLocalPhone(user.phone) || user.phone.trim()
      : null
    const isChangingPhone = Boolean(
      phone !== undefined && cleanPhone !== existingNormalizedPhone
    )

    // Jika mengubah email atau nomor telepon, wajibkan verifikasi OTP ke nomor telepon saja!
    if (isChangingEmail || isChangingPhone) {
      if (isChangingEmail && cleanEmail) {
        const existingEmailUser = await prisma.user.findFirst({
          where: {
            email: cleanEmail,
            id: { not: session.user.id },
          },
          select: { id: true },
        })
        if (existingEmailUser) {
          return NextResponse.json(
            { error: 'Alamat email sudah digunakan oleh akun lain' },
            { status: 400 }
          )
        }
      }

      if (isChangingPhone && cleanPhone) {
        const existingPhoneUser = await prisma.user.findFirst({
          where: {
            phone: cleanPhone,
            id: { not: session.user.id },
          },
          select: { id: true },
        })
        if (existingPhoneUser) {
          return NextResponse.json(
            { error: 'Nomor telepon sudah digunakan oleh akun lain' },
            { status: 400 }
          )
        }
      }

      // Tentukan target nomor telepon untuk verifikasi OTP (murni ke nomor telepon saja)
      // Security: Jika mengubah email (termasuk jika mengubah email + nomor HP bersamaan),
      // WAJIB kirim OTP ke nomor telepon LAMA pemilik akun agar penyerang tidak bisa bypass
      // dengan mengganti email + phone sekaligus ke nomor penyerang.
      const targetPhone = isChangingEmail
        ? existingNormalizedPhone || cleanPhone
        : isChangingPhone && cleanPhone
          ? cleanPhone
          : existingNormalizedPhone || cleanPhone

      if (!targetPhone) {
        return NextResponse.json(
          {
            error:
              'Nomor WhatsApp / telepon pengelola diperlukan untuk menerima kode verifikasi OTP',
          },
          { status: 400 }
        )
      }

      const otpPurpose = isChangingEmail ? 'CHANGE_EMAIL' : 'CHANGE_PHONE'

      // Jika belum menyertakan kode OTP atau request OTP baru
      if (action === 'request-otp' || !otp || String(otp).trim() === '') {
        const otpData = await createAndSendWhatsAppOtp(
          session.user.id,
          targetPhone,
          otpPurpose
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

        const maskedPhone = targetPhone.replace(/(\d{4})\d+(\d{3})/, '$1****$2')

        return NextResponse.json({
          requiresOtp: true,
          otpPurpose,
          phone: targetPhone,
          maskedPhone,
          otpPreview:
            process.env.NODE_ENV !== 'production' ? otpData.code : undefined,
          expiresInSeconds: otpData.expiresInSeconds,
          message:
            isChangingEmail && isChangingPhone
              ? 'Verifikasi OTP nomor telepon diperlukan untuk mengubah email dan nomor telepon akun'
              : isChangingEmail
                ? 'Verifikasi OTP nomor telepon diperlukan untuk mengubah alamat email akun'
                : 'Verifikasi OTP nomor telepon diperlukan untuk mengubah nomor telepon akun',
        })
      }

      // Verifikasi kode OTP WhatsApp
      const verifyRes = verifyWhatsAppOtp(
        session.user.id,
        String(otp).trim(),
        otpPurpose
      )
      if (!verifyRes.success) {
        return NextResponse.json(
          {
            error:
              verifyRes.error ||
              'Kode OTP verifikasi nomor telepon tidak cocok atau telah kedaluwarsa',
          },
          { status: 400 }
        )
      }
    }

    // Sanitasi nomor telepon agar tidak melanggar unique constraint
    let sanitizedPhone: string | null | undefined = undefined
    if (isChangingPhone) {
      sanitizedPhone = cleanPhone
    }

    // If changing password, verify current password
    if (newPassword) {
      if (!currentPassword) {
        return NextResponse.json(
          { error: 'Password saat ini diperlukan' },
          { status: 400 }
        )
      }

      const userWithPassword = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { password: true },
      })

      if (!userWithPassword?.password) {
        return NextResponse.json(
          { error: 'Password tidak ditemukan' },
          { status: 400 }
        )
      }

      const isValid = await bcrypt.compare(
        currentPassword,
        userWithPassword.password
      )

      if (!isValid) {
        return NextResponse.json(
          { error: 'Password saat ini salah' },
          { status: 400 }
        )
      }
    }

    // Prepare update data for User
    interface UpdateData {
      name?: string
      phone?: string | null
      image?: string
      email?: string
      password?: string
      tokenVersion?: { increment: number }
    }
    const updateData: UpdateData = {
      ...(name !== undefined && { name }),
      ...(sanitizedPhone !== undefined && { phone: sanitizedPhone }),
      ...(image !== undefined && { image }),
      ...(email !== undefined && { email }),
    }

    // Hash new password if provided (enforce minimum length & invalidate existing sessions)
    if (newPassword) {
      if (typeof newPassword !== 'string' || newPassword.length < 6) {
        return NextResponse.json(
          { error: 'Password baru minimal 6 karakter' },
          { status: 400 }
        )
      }
      const hashedPassword = await bcrypt.hash(newPassword, 12)
      updateData.password = hashedPassword
      updateData.tokenVersion = { increment: 1 }
    }

    // Run in transaction if updating both User and Store
    const result = await prisma.$transaction(async (tx) => {
      let updatedUser: any
      try {
        updatedUser = await tx.user.update({
          where: { id: session.user.id },
          data: updateData,
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
            phone: true,
            role: true,
            storeId: true,
          },
        })
      } catch (userErr: any) {
        if (userErr?.code === 'P2002') {
          // Unique constraint violation (biasanya field phone), simpan data lainnya tanpa menimpa phone
          delete updateData.phone
          updatedUser = await tx.user.update({
            where: { id: session.user.id },
            data: updateData,
            select: {
              id: true,
              name: true,
              email: true,
              image: true,
              phone: true,
              role: true,
              storeId: true,
            },
          })
        } else {
          throw userErr
        }
      }

      let updatedStore: any = null
      // Security: ONLY STORE_ADMIN (or SUPER_ADMIN) may modify store profile/bank details.
      // Block STORE_SALES, AFTER_SALES, CONTENT_EDITOR, FINANCE_ADMIN from tampering with store or creating rogue stores.
      if (
        storeData &&
        (user.role === 'STORE_ADMIN' || user.role === 'SUPER_ADMIN')
      ) {
        let targetStoreId = user.storeId
        if (!targetStoreId && user.role === 'STORE_ADMIN') {
          const existingStore = await tx.store.findFirst({
            where: { email: user.email },
            select: { id: true },
          })
          if (existingStore) {
            targetStoreId = existingStore.id
          } else {
            let baseSlug = (storeData.storeName || 'toko-cabang')
              .toLowerCase()
              .trim()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, '')
            if (!baseSlug) baseSlug = `toko-${Date.now()}`
            const existingSlug = await tx.store.findUnique({
              where: { slug: baseSlug },
              select: { id: true },
            })
            const finalSlug = existingSlug
              ? `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}`
              : baseSlug

            const createdStore = await tx.store.create({
              data: {
                name: storeData.storeName || 'Cabang Toko Fisik',
                slug: finalSlug,
                companyName: storeData.companyName || 'PT Cabang Toko',
                address: storeData.address || 'Alamat Toko',
                city: storeData.city || 'Tangerang',
                province: storeData.province || 'Banten',
                postalCode: storeData.postalCode || null,
                phone: storeData.phone || user.email || '081200000000',
                email: user.email,
                isActive: true,
                rating: 5.0,
                commissionRate: 2.0,
                isPkp: Boolean(storeData.isPkp ?? true),
                vatRate: parseFloat(String(storeData.vatRate)) || 11.0,
                kppName: storeData.kppName || null,
              },
            })
            targetStoreId = createdStore.id
          }

          await tx.user.update({
            where: { id: session.user.id },
            data: { storeId: targetStoreId },
          })
          updatedUser.storeId = targetStoreId
        }

        const effectiveStoreId = targetStoreId!
        const {
          storeName,
          companyName,
          tagline,
          description,
          logo,
          banner,
          heroImage,
          heroMobileImage,
          heroTitle,
          heroSubtitle,
          heroDescription,
          heroProductId,
          campaignKicker,
          campaignTitle,
          campaignSubtitle,
          campaignDescription,
          campaignProductId,
          secondaryBanner,
          secondaryBannerTitle,
          secondaryBannerDesc,
          taxId,
          address,
          city,
          province,
          postalCode,
          phone: storePhone,
          whatsapp,
          bankName,
          accountNumber,
          accountName,
          isPkp,
          vatRate,
          kppName,
          schedules,
        } = storeData

        updatedStore = await (tx.store.update as any)({
          where: { id: effectiveStoreId },
          data: {
            ...(storeName && { name: storeName }),
            ...(companyName && { companyName }),

            ...(tagline !== undefined && {
              tagline: tagline ? String(tagline).trim().slice(0, 150) : null,
            }),
            ...(description !== undefined && {
              description: description
                ? String(description).trim().slice(0, 1000)
                : null,
            }),
            ...(logo !== undefined && {
              logo: logo ? String(logo).trim() : null,
            }),
            ...(banner !== undefined && {
              banner: banner ? String(banner).trim() : null,
            }),
            ...(taxId !== undefined && {
              taxId: taxId ? String(taxId).trim() : null,
            }),
            ...(address && { address }),
            ...(city && { city }),
            ...(province && { province }),
            ...(postalCode !== undefined && {
              postalCode: postalCode ? String(postalCode).trim() : null,
            }),
            ...(storePhone && {
              phone: normalizeToLocalPhone(String(storePhone)),
            }),
            ...(whatsapp !== undefined && {
              whatsapp: whatsapp
                ? normalizeToLocalPhone(String(whatsapp))
                : null,
            }),
            ...(isPkp !== undefined && { isPkp: Boolean(isPkp) }),
            ...(vatRate !== undefined && {
              vatRate: Math.max(
                0,
                Math.min(20, parseFloat(String(vatRate)) || 11.0)
              ),
            }),
            ...(kppName !== undefined && {
              kppName: kppName ? String(kppName).trim() : null,
            }),
            taxType: 'INCLUSIVE',
          },
          select: {
            id: true,
            name: true,
            slug: true,
            companyName: true,
            tagline: true,
            description: true,
            logo: true,
            banner: true,
            taxId: true,
            isPkp: true,
            vatRate: true,
            kppName: true,
            address: true,
            city: true,
            province: true,
            postalCode: true,
            phone: true,
            whatsapp: true,
            bankAccounts: true,
            schedules: true,
          },
        })

        // Robustly update visual customization fields via raw SQL directly on PostgreSQL
        // This guarantees execution succeeds even if Next.js dev server has not been restarted
        const visualUpdates: string[] = []
        const visualParams: any[] = []
        let paramIdx = 1

        const addVisualField = (colName: string, val: any, maxLen?: number) => {
          if (val !== undefined) {
            visualUpdates.push(`"${colName}" = $${paramIdx++}`)
            if (val === null || val === '') {
              visualParams.push(null)
            } else {
              const strVal = String(val).trim()
              visualParams.push(maxLen ? strVal.slice(0, maxLen) : strVal)
            }
          }
        }

        addVisualField('heroImage', heroImage)
        addVisualField('heroMobileImage', heroMobileImage)
        addVisualField('heroTitle', heroTitle, 100)
        addVisualField('heroSubtitle', heroSubtitle, 100)
        addVisualField('heroDescription', heroDescription, 500)
        addVisualField('heroProductId', heroProductId, 100)
        addVisualField('campaignKicker', campaignKicker, 100)
        addVisualField('campaignTitle', campaignTitle, 100)
        addVisualField('campaignSubtitle', campaignSubtitle, 100)
        addVisualField('campaignDescription', campaignDescription, 500)
        addVisualField('campaignProductId', campaignProductId, 100)
        addVisualField('secondaryBanner', secondaryBanner)
        addVisualField('secondaryBannerTitle', secondaryBannerTitle, 100)
        addVisualField('secondaryBannerDesc', secondaryBannerDesc, 500)

        if (visualUpdates.length > 0) {
          visualParams.push(effectiveStoreId)
          const sql = `UPDATE stores SET ${visualUpdates.join(', ')}, "updatedAt" = NOW() WHERE id = $${paramIdx}`
          await tx.$executeRawUnsafe(sql, ...visualParams)

          if (updatedStore) {
            visualUpdates.forEach((item, idx) => {
              const col = item.split('"')[1]
              updatedStore[col] = visualParams[idx]
            })
          }
        }

        if (Array.isArray(schedules)) {
          await tx.storeSchedule.deleteMany({
            where: { storeId: effectiveStoreId },
          })
          const validSchedules = schedules
            .filter((s: any) => s.day && typeof s.day === 'string')
            .map((s: any) => ({
              storeId: effectiveStoreId as string,
              day: s.day,
              openTime: String(s.openTime || '09:00').slice(0, 5),
              closeTime: String(s.closeTime || '21:00').slice(0, 5),
              isClosed: Boolean(s.isClosed),
            }))
          if (validSchedules.length > 0) {
            await tx.storeSchedule.createMany({
              data: validSchedules,
            })
          }
        }

        // Jika foto logo toko diupdate dan foto pengelola belum ada, sinkronkan ke akun user
        if (logo && !updateData.image) {
          await tx.user.update({
            where: { id: session.user.id },
            data: { image: logo },
          })
        }

        // Update or create primary bank account
        if (bankName && accountNumber && accountName) {
          const existingBank = await tx.storeBankAccount.findFirst({
            where: { storeId: effectiveStoreId },
          })

          const isBankChanged =
            !existingBank ||
            existingBank.bankName !== bankName ||
            existingBank.accountNumber !== accountNumber ||
            existingBank.accountName !== accountName

          if (existingBank) {
            await tx.storeBankAccount.update({
              where: { id: existingBank.id },
              data: {
                bankName,
                accountNumber,
                accountName,
              },
            })
          } else {
            await tx.storeBankAccount.create({
              data: {
                storeId: effectiveStoreId,
                bankName,
                accountNumber,
                accountName,
                isPrimary: true,
              },
            })
          }

          if (isBankChanged) {
            await tx.store.update({
              where: { id: effectiveStoreId },
              data: { bankAccountUpdatedAt: new Date() } as any,
            })
          }
        }
      }

      return { updatedUser, updatedStore }
    })

    return NextResponse.json({
      success: true,
      user: result.updatedUser,
      store: result.updatedStore,
      message: 'Profil berhasil diperbarui',
    })
  } catch (error) {
    console.error('Error updating admin profile:', error)
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Internal server error',
      },
      { status: 500 }
    )
  }
}
