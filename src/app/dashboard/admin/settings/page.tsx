'use client'

import { useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import { useSession } from 'next-auth/react'

import { usePageGuard } from '@/hooks/use-page-guard'
import { BrandLottieLoader } from '@/components/ui/brand-lottie-loader'
import { validateAndCompressImage } from '@/lib/media-upload-client'
import { normalizeToLocalPhone } from '@/lib/utils'
import AddressMapPicker, {
  GeocodeAddressData,
} from '@/components/maps/address-map-picker'
import {
  SearchableCombobox,
  ComboboxOption,
} from '@/components/ui/searchable-combobox'
import { INDONESIA_PROVINCES } from '@/data/indonesia-regions'
import {
  User,
  Phone,
  Mail,
  Upload,
  Loader2,
  Save,
  Lock,
  Building2,
  MapPin,
  Crosshair,
  MessageSquare,
  ShieldCheck,
  Store,
  Landmark,
  CheckCircle2,
  KeyRound,
  Sparkles,
  Smartphone,
  Layers,
  Camera,
  Trash2,
  ExternalLink,
  Eye,
  EyeOff,
  RefreshCw,
  AlertCircle,
  Monitor,
  LayoutTemplate,
  Package,
  ShoppingBag,
  X,
  Check,
} from 'lucide-react'

export default function AdminSettingsPage() {
  const searchParams = useSearchParams()
  const isOnboarding =
    searchParams?.get('onboarding') === 'true' ||
    searchParams?.get('setup') === 'required'
  usePageGuard('/dashboard/admin/settings')
  const { data: session, update: updateSession } = useSession()
  const sessionRole = (session?.user as { role?: string })?.role || ''
  const [userRole, setUserRole] = useState(sessionRole)
  const [activeTab, setActiveTab] = useState<
    'STORE' | 'STORE_PAGE' | 'ADMIN' | 'SECURITY'
  >(sessionRole === 'STORE_ADMIN' || isOnboarding ? 'STORE' : 'ADMIN')

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [uploadingBanner, setUploadingBanner] = useState(false)
  const [uploadingHeroDesktop, setUploadingHeroDesktop] = useState(false)
  const [uploadingHeroMobile, setUploadingHeroMobile] = useState(false)
  const [uploadingSecondaryBanner, setUploadingSecondaryBanner] =
    useState(false)
  const [uploadingUserImage, setUploadingUserImage] = useState(false)
  const [storeSlug, setStoreSlug] = useState('')

  useEffect(() => {
    if (sessionRole && !userRole) {
      setUserRole(sessionRole)
      if (sessionRole === 'STORE_ADMIN') {
        setActiveTab('STORE')
      }
    }
  }, [sessionRole, userRole])

  // User Profile Form State
  const [userForm, setUserForm] = useState({
    name: '',
    phone: '',
    image: '',
    email: '',
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  })

  // State untuk Reset Password via OTP Akun Pengelola
  const [resetOtpMode, setResetOtpMode] = useState(false)
  const [isSendingResetOtp, setIsSendingResetOtp] = useState(false)
  const [isVerifyingResetOtp, setIsVerifyingResetOtp] = useState(false)
  const [isSavingNewPassword, setIsSavingNewPassword] = useState(false)
  const [resetOtp, setResetOtp] = useState('')
  const [isResetOtpVerified, setIsResetOtpVerified] = useState(false)
  const [resetNewPassword, setResetNewPassword] = useState('')
  const [resetConfirmPassword, setResetConfirmPassword] = useState('')
  const [showResetNewPassword, setShowResetNewPassword] = useState(false)
  const [showResetConfirmPassword, setShowResetConfirmPassword] =
    useState(false)
  const [resetCooldown, setResetCooldown] = useState(0)
  const [resetCountdown, setResetCountdown] = useState(300)
  const [resetOtpPreview, setResetOtpPreview] = useState<string | null>(null)
  const [resetError, setResetError] = useState<string | null>(null)

  // Snapshot profil awal untuk mendeteksi perubahan email atau nomor telepon
  const [initialProfile, setInitialProfile] = useState({
    email: '',
    phone: '',
  })

  // State Verifikasi OTP Nomor Telepon untuk Perubahan Email atau Nomor Telepon
  const [isProfileOtpModalOpen, setIsProfileOtpModalOpen] = useState(false)
  const [profileOtpCode, setProfileOtpCode] = useState('')
  const [profileOtpPurpose, setProfileOtpPurpose] = useState<
    'CHANGE_EMAIL' | 'CHANGE_PHONE'
  >('CHANGE_PHONE')
  const [profileOtpTargetPhone, setProfileOtpTargetPhone] = useState('')
  const [profileOtpMaskedPhone, setProfileOtpMaskedPhone] = useState('')
  const [profileOtpExpiresIn, setProfileOtpExpiresIn] = useState(300)
  const [profileOtpPreview, setProfileOtpPreview] = useState<string | null>(
    null
  )
  const [profileOtpError, setProfileOtpError] = useState<string | null>(null)
  const [isVerifyingProfileOtp, setIsVerifyingProfileOtp] = useState(false)
  const [isRequestingProfileOtp, setIsRequestingProfileOtp] = useState(false)

  // Countdown timer untuk OTP Verifikasi Profil ke Nomor Telepon
  useEffect(() => {
    if (!isProfileOtpModalOpen || profileOtpExpiresIn <= 0) return
    const timer = setInterval(() => {
      setProfileOtpExpiresIn((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [isProfileOtpModalOpen, profileOtpExpiresIn])

  // Cooldown timer ticker
  useEffect(() => {
    if (resetCooldown <= 0) return
    const timer = setInterval(() => {
      setResetCooldown((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [resetCooldown])

  // Countdown timer ticker for OTP expiration
  useEffect(() => {
    if (!resetOtpMode || resetCountdown <= 0) return
    const timer = setInterval(() => {
      setResetCountdown((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [resetOtpMode, resetCountdown])

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  // Store Profile Form State (hanya untuk role STORE_ADMIN)
  const [storeProducts, setStoreProducts] = useState<any[]>([])
  const [storeForm, setStoreForm] = useState({
    storeName: '',
    companyName: '',
    logo: '',
    banner: '',
    heroImage: '',
    heroMobileImage: '',
    heroTitle: '',
    heroSubtitle: '',
    heroDescription: '',
    heroProductId: '',
    campaignKicker: '',
    campaignTitle: '',
    campaignSubtitle: '',
    campaignDescription: '',
    campaignProductId: '',
    secondaryBanner: '',
    secondaryBannerTitle: '',
    secondaryBannerDesc: '',
    tagline: '',
    description: '',
    taxId: '',
    address: '',
    city: 'Jakarta Pusat',
    province: 'DKI Jakarta',
    district: '',
    village: '',
    postalCode: '',
    latitude: null as number | null,
    longitude: null as number | null,
    phone: '',
    whatsapp: '',
    bankName: 'Bank Mandiri',
    accountNumber: '',
    accountName: '',
  })

  // 4-Level Indonesian Region & GPS States
  const [provinceList, setProvinceList] = useState<ComboboxOption[]>([])
  const [cityList, setCityList] = useState<ComboboxOption[]>([])
  const [districtList, setDistrictList] = useState<ComboboxOption[]>([])
  const [villageList, setVillageList] = useState<ComboboxOption[]>([])
  const [loadingProvinces, setLoadingProvinces] = useState(false)
  const [loadingCities, setLoadingCities] = useState(false)
  const [loadingDistricts, setLoadingDistricts] = useState(false)
  const [loadingVillages, setLoadingVillages] = useState(false)
  const [isDetectingGps, setIsDetectingGps] = useState(false)

  const fetchCities = useCallback(async (provId: string) => {
    if (!provId) {
      setCityList([])
      return
    }
    setLoadingCities(true)
    try {
      const res = await fetch(
        `/api/regions?type=regencies&provinceId=${provId}`
      )
      if (res.ok) {
        const data = await res.json()
        setCityList(data.map((c: any) => ({ id: c.id, name: c.name })))
      }
    } catch (err) {
      console.error('Error loading cities:', err)
    } finally {
      setLoadingCities(false)
    }
  }, [])

  const fetchDistricts = useCallback(async (regId: string) => {
    if (!regId) {
      setDistrictList([])
      return
    }
    setLoadingDistricts(true)
    try {
      const res = await fetch(`/api/regions?type=districts&regencyId=${regId}`)
      if (res.ok) {
        const data = await res.json()
        setDistrictList(data.map((d: any) => ({ id: d.id, name: d.name })))
      }
    } catch (err) {
      console.error('Error loading districts:', err)
    } finally {
      setLoadingDistricts(false)
    }
  }, [])

  const fetchVillages = useCallback(async (distId: string) => {
    if (!distId) {
      setVillageList([])
      return
    }
    setLoadingVillages(true)
    try {
      const res = await fetch(`/api/regions?type=villages&districtId=${distId}`)
      if (res.ok) {
        const data = await res.json()
        setVillageList(data.map((v: any) => ({ id: v.id, name: v.name })))
      }
    } catch (err) {
      console.error('Error loading villages:', err)
    } finally {
      setLoadingVillages(false)
    }
  }, [])

  useEffect(() => {
    const loadProvinces = async () => {
      setLoadingProvinces(true)
      try {
        const res = await fetch('/api/regions?type=provinces')
        if (res.ok) {
          const data = await res.json()
          setProvinceList(data.map((p: any) => ({ id: p.id, name: p.name })))
        } else {
          setProvinceList(
            INDONESIA_PROVINCES.map((p, idx) => ({
              id: String(idx + 1),
              name: p.name,
            }))
          )
        }
      } catch {
        setProvinceList(
          INDONESIA_PROVINCES.map((p, idx) => ({
            id: String(idx + 1),
            name: p.name,
          }))
        )
      } finally {
        setLoadingProvinces(false)
      }
    }
    loadProvinces()
  }, [])

  // Sinkronkan opsi dropdown wilayah berjenjang saat profil toko atau GPS terisi
  useEffect(() => {
    if (!storeForm.province || provinceList.length === 0) return
    const provQuery = storeForm.province.toLowerCase().trim()
    const matched =
      provinceList.find((p) => p.name.toLowerCase() === provQuery) ||
      provinceList.find(
        (p) =>
          p.name.toLowerCase().includes(provQuery) ||
          provQuery.includes(p.name.toLowerCase())
      )
    if (matched?.id) fetchCities(matched.id)
  }, [storeForm.province, provinceList, fetchCities])

  useEffect(() => {
    if (!storeForm.city || cityList.length === 0) return
    const cityQuery = storeForm.city.toLowerCase().trim()
    const matched =
      cityList.find((c) => c.name.toLowerCase() === cityQuery) ||
      cityList.find(
        (c) =>
          c.name.toLowerCase().includes(cityQuery) ||
          cityQuery.includes(c.name.toLowerCase())
      )
    if (matched?.id) fetchDistricts(matched.id)
  }, [storeForm.city, cityList, fetchDistricts])

  useEffect(() => {
    if (!storeForm.district || districtList.length === 0) return
    const distQuery = storeForm.district.toLowerCase().trim()
    const matched =
      districtList.find((d) => d.name.toLowerCase() === distQuery) ||
      districtList.find(
        (d) =>
          d.name.toLowerCase().includes(distQuery) ||
          distQuery.includes(d.name.toLowerCase())
      )
    if (matched?.id) fetchVillages(matched.id)
  }, [storeForm.district, districtList, fetchVillages])

  const handleProvinceChange = (name: string, opt?: ComboboxOption) => {
    setStoreForm((prev) => ({
      ...prev,
      province: name,
      city: '',
      district: '',
      village: '',
    }))
    setDistrictList([])
    setVillageList([])

    const matchedId =
      opt?.id ||
      provinceList.find((p) => p.name.toLowerCase() === name.toLowerCase())?.id
    if (matchedId) {
      fetchCities(matchedId)
    } else {
      setCityList([])
    }
  }

  const handleCityChange = (name: string, opt?: ComboboxOption) => {
    let autoPostal = ''
    for (const prov of INDONESIA_PROVINCES) {
      const foundCity = prov.cities.find(
        (c) => c.name.toLowerCase() === name.toLowerCase()
      )
      if (foundCity?.postalCode) {
        autoPostal = foundCity.postalCode
        break
      }
    }

    setStoreForm((prev) => ({
      ...prev,
      city: name,
      district: '',
      village: '',
      postalCode: prev.postalCode || autoPostal,
    }))
    setVillageList([])

    const matchedId =
      opt?.id ||
      cityList.find((c) => c.name.toLowerCase() === name.toLowerCase())?.id
    if (matchedId) {
      fetchDistricts(matchedId)
    } else {
      setDistrictList([])
    }
  }

  const handleDistrictChange = (name: string, opt?: ComboboxOption) => {
    setStoreForm((prev) => ({
      ...prev,
      district: name,
      village: '',
    }))

    const matchedId =
      opt?.id ||
      districtList.find((d) => d.name.toLowerCase() === name.toLowerCase())?.id
    if (matchedId) {
      fetchVillages(matchedId)
    } else {
      setVillageList([])
    }
  }

  const handleVillageChange = (name: string) => {
    setStoreForm((prev) => ({
      ...prev,
      village: name,
    }))
  }

  const applyGeocodedLocation = useCallback(
    (lat: number, lng: number, addrData?: string | GeocodeAddressData) => {
      setStoreForm((prev) => {
        const next = {
          ...prev,
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
        }

        if (!addrData) return next
        if (typeof addrData === 'string') {
          return { ...next, address: addrData }
        }

        if (addrData.fullAddress) next.address = addrData.fullAddress
        if (addrData.province) {
          const provQuery = addrData.province.toLowerCase().trim()
          const matched =
            provinceList.find((p) => p.name.toLowerCase() === provQuery) ||
            provinceList.find(
              (p) =>
                p.name.toLowerCase().includes(provQuery) ||
                provQuery.includes(p.name.toLowerCase())
            )
          if (matched) {
            next.province = matched.name
            if (matched.id) fetchCities(matched.id)
          } else {
            next.province = addrData.province
          }
        }
        if (addrData.city) next.city = addrData.city
        if (addrData.district) next.district = addrData.district
        if (addrData.village) next.village = addrData.village
        if (addrData.postalCode) {
          next.postalCode = addrData.postalCode
        } else if (addrData.city) {
          for (const prov of INDONESIA_PROVINCES) {
            const foundCity = prov.cities.find(
              (c) =>
                c.name.toLowerCase().includes(addrData.city!.toLowerCase()) ||
                addrData.city!.toLowerCase().includes(c.name.toLowerCase())
            )
            if (foundCity?.postalCode) {
              next.postalCode = foundCity.postalCode
              break
            }
          }
        }

        return next
      })
    },
    [provinceList, fetchCities]
  )

  const handleDetectStoreGps = () => {
    if (!navigator.geolocation) {
      toast.error('Browser Anda tidak mendukung fitur geolokasi GPS.')
      return
    }
    setIsDetectingGps(true)
    toast.info('Mendeteksi lokasi & alamat toko saat ini...')
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude
        const lng = pos.coords.longitude
        try {
          const revRes = await fetch(`/api/geo/reverse?lat=${lat}&lng=${lng}`)
          const revData = await revRes.json()
          if (revRes.ok && revData) {
            applyGeocodedLocation(lat, lng, revData)
            toast.success('Lokasi terkini & detail alamat berhasil diambil!')
          } else {
            applyGeocodedLocation(lat, lng)
            toast.success('Koordinat GPS berhasil diperbarui!')
          }
        } catch {
          applyGeocodedLocation(lat, lng)
          toast.success('Koordinat GPS berhasil diperbarui!')
        } finally {
          setIsDetectingGps(false)
        }
      },
      () => {
        setIsDetectingGps(false)
        toast.error(
          'Gagal mengakses GPS. Pastikan izin lokasi di browser diaktifkan.'
        )
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const isStoreAdmin =
    userRole === 'STORE_ADMIN' || sessionRole === 'STORE_ADMIN'
  const isSuperAdmin =
    userRole === 'SUPER_ADMIN' || sessionRole === 'SUPER_ADMIN'
  const isAdminPlatform = userRole === 'ADMIN' || sessionRole === 'ADMIN'

  useEffect(() => {
    fetchProfile()
  }, [])

  const fetchProfile = async () => {
    try {
      const res = await fetch('/api/admin/profile')
      if (res.ok) {
        const data = await res.json()
        const user = data.user
        const store = data.store

        const role = user.role || 'ADMIN'
        setUserRole(role)

        if (data.products && Array.isArray(data.products)) {
          setStoreProducts(data.products)
        }

        // Set default tab based on role
        if (role === 'STORE_ADMIN') {
          setActiveTab('STORE')
        } else {
          setActiveTab('ADMIN')
        }

        const fetchedEmail = (user.email || '').trim().toLowerCase()
        const fetchedPhone = normalizeToLocalPhone(user.phone || '')

        setUserForm({
          name: user.name || '',
          phone: fetchedPhone,
          image: user.image || '',
          email: user.email || '',
          currentPassword: '',
          newPassword: '',
          confirmPassword: '',
        })

        setInitialProfile({
          email: fetchedEmail,
          phone: fetchedPhone,
        })

        if (store) {
          interface StoreBankAccount {
            bankName?: string
            accountNumber?: string
            accountName?: string
            isPrimary?: boolean
          }
          const accounts = (store.bankAccounts || []) as StoreBankAccount[]
          const primaryBank = accounts.find((b) => b.isPrimary) ||
            accounts[0] || {
              bankName: 'Bank Central Asia (BCA)',
              accountNumber: '5270918234',
              accountName: store.companyName || '',
            }

          setStoreSlug(store.slug || '')

          const rawAddr = store.address || ''
          const parsedVillageMatch = rawAddr.match(/Kel\.\s*([^,\n]+)/i)
          const parsedDistrictMatch = rawAddr.match(/Kec\.\s*([^,\n]+)/i)

          setStoreForm({
            storeName: store.name || '',
            companyName: store.companyName || '',
            logo: store.logo || '',
            banner: store.banner || '',
            heroImage: store.heroImage || '',
            heroMobileImage: store.heroMobileImage || '',
            heroTitle: store.heroTitle || '',
            heroSubtitle: store.heroSubtitle || '',
            heroDescription: store.heroDescription || '',
            heroProductId: store.heroProductId || '',
            campaignKicker: store.campaignKicker || '',
            campaignTitle: store.campaignTitle || '',
            campaignSubtitle: store.campaignSubtitle || '',
            campaignDescription: store.campaignDescription || '',
            campaignProductId: store.campaignProductId || '',
            secondaryBanner: store.secondaryBanner || '',
            secondaryBannerTitle: store.secondaryBannerTitle || '',
            secondaryBannerDesc: store.secondaryBannerDesc || '',
            tagline: store.tagline || '',
            description: store.description || '',
            taxId: store.taxId || '',
            address: rawAddr,
            city: store.city || 'Jakarta Pusat',
            province: store.province || 'DKI Jakarta',
            district: parsedDistrictMatch?.[1]?.trim() || '',
            village: parsedVillageMatch?.[1]?.trim() || '',
            postalCode: store.postalCode || '',
            latitude:
              typeof store.latitude === 'number' ? store.latitude : null,
            longitude:
              typeof store.longitude === 'number' ? store.longitude : null,
            phone: normalizeToLocalPhone(store.phone || ''),
            whatsapp: normalizeToLocalPhone(
              store.whatsapp || store.phone || ''
            ),
            bankName: primaryBank.bankName || 'Bank Central Asia (BCA)',
            accountNumber: primaryBank.accountNumber || '5270918234',
            accountName:
              primaryBank.accountName ||
              store.companyName ||
              'PT Gadget Jaya Sentosa',
          })
        }
      }
    } catch (error) {
      console.error('Error fetching profile:', error)
      toast.error('Gagal memuat informasi profil')
    } finally {
      setLoading(false)
    }
  }

  const handleRequestProfileOtp = async (
    purpose: 'CHANGE_EMAIL' | 'CHANGE_PHONE'
  ) => {
    setIsRequestingProfileOtp(true)
    setProfileOtpError(null)
    try {
      const payload: Record<string, unknown> = {
        action: 'request-otp',
        name: userForm.name,
        phone: userForm.phone,
        email: userForm.email,
        image: userForm.image,
      }
      if (isStoreAdmin) {
        payload.storeData = storeForm
      }

      const res = await fetch('/api/admin/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (!res.ok) {
        const errMsg = data.error || 'Gagal mengirim kode verifikasi OTP'
        setProfileOtpError(errMsg)
        toast.error(errMsg)
        return
      }

      if (data.requiresOtp) {
        setProfileOtpPurpose(data.otpPurpose || purpose)
        setProfileOtpTargetPhone(data.phone || userForm.phone)
        setProfileOtpMaskedPhone(data.maskedPhone || userForm.phone)
        setProfileOtpExpiresIn(data.expiresInSeconds || 300)
        setProfileOtpPreview(data.otpPreview || null)
        setProfileOtpCode('')
        setProfileOtpError(null)
        setIsProfileOtpModalOpen(true)
        toast.success(
          `Kode OTP verifikasi berhasil dikirim ke nomor WhatsApp ${data.maskedPhone || userForm.phone}`
        )
      }
    } catch (err) {
      console.error('Error requesting profile OTP:', err)
      const connErr =
        'Terjadi kendala koneksi saat mengirim kode verifikasi OTP'
      setProfileOtpError(connErr)
      toast.error(connErr)
    } finally {
      setIsRequestingProfileOtp(false)
    }
  }

  const handleVerifyAndSubmitProfileOtp = async () => {
    const code = profileOtpCode.trim()
    if (code.length !== 6) {
      setProfileOtpError('Kode OTP harus terdiri dari 6 digit angka')
      return
    }

    setIsVerifyingProfileOtp(true)
    setProfileOtpError(null)
    try {
      await handleSave(undefined, code)
    } catch {
      setProfileOtpError('Gagal memverifikasi kode OTP')
    } finally {
      setIsVerifyingProfileOtp(false)
    }
  }

  const handleSave = async (e?: React.FormEvent, verifiedOtp?: string) => {
    if (e) e.preventDefault()

    // Validate password fields if filled
    if (userForm.newPassword) {
      if (!userForm.currentPassword) {
        toast.error('Masukkan password saat ini untuk ganti password')
        return
      }
      if (userForm.newPassword.length < 6) {
        toast.error('Password baru minimal 6 karakter')
        return
      }
      if (userForm.newPassword !== userForm.confirmPassword) {
        toast.error('Konfirmasi password tidak cocok')
        return
      }
    }

    // Deteksi apakah ada perubahan email atau nomor telepon akun
    const cleanEmail = userForm.email.trim().toLowerCase()
    const cleanPhone = normalizeToLocalPhone(userForm.phone)
    const initialEmail = initialProfile.email.trim().toLowerCase()
    const initialPhone = normalizeToLocalPhone(initialProfile.phone)

    const isEmailChanged = Boolean(
      cleanEmail && initialEmail && cleanEmail !== initialEmail
    )
    const isPhoneChanged = Boolean(cleanPhone !== initialPhone)

    // Jika email atau nomor telepon berubah dan belum ada kode OTP yang diverifikasi, minta verifikasi ke nomor telepon!
    if ((isEmailChanged || isPhoneChanged) && !verifiedOtp) {
      await handleRequestProfileOtp(
        isPhoneChanged ? 'CHANGE_PHONE' : 'CHANGE_EMAIL'
      )
      return
    }

    setSaving(true)
    try {
      const payload: Record<string, unknown> = {
        name: userForm.name,
        phone: userForm.phone,
        image: userForm.image,
        email: userForm.email,
        currentPassword: userForm.currentPassword || undefined,
        newPassword: userForm.newPassword || undefined,
        otp: verifiedOtp || undefined,
      }

      // Hanya sertakan data toko jika role STORE_ADMIN
      if (isStoreAdmin) {
        let composedAddress = storeForm.address.trim()
        if (
          storeForm.village.trim() &&
          !composedAddress
            .toLowerCase()
            .includes(storeForm.village.trim().toLowerCase())
        ) {
          composedAddress = composedAddress
            ? `${composedAddress}, Kel. ${storeForm.village.trim()}`
            : `Kel. ${storeForm.village.trim()}`
        }
        if (
          storeForm.district.trim() &&
          !composedAddress
            .toLowerCase()
            .includes(storeForm.district.trim().toLowerCase())
        ) {
          composedAddress = composedAddress
            ? `${composedAddress}, Kec. ${storeForm.district.trim()}`
            : `Kec. ${storeForm.district.trim()}`
        }
        payload.storeData = {
          ...storeForm,
          address: composedAddress,
        }
      }

      const res = await fetch('/api/admin/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (res.ok && data.success) {
        setIsProfileOtpModalOpen(false)
        setProfileOtpCode('')
        setProfileOtpError(null)
        setInitialProfile({
          email: cleanEmail,
          phone: cleanPhone,
        })

        toast.success(
          isStoreAdmin
            ? 'Pengaturan profil & toko berhasil disimpan!'
            : 'Pengaturan akun & keamanan berhasil disimpan!'
        )
        setUserForm((prev) => ({
          ...prev,
          currentPassword: '',
          newPassword: '',
          confirmPassword: '',
        }))

        // Update live session immediately so sidebar avatar reflects changes
        if (updateSession) {
          try {
            await updateSession({
              name: userForm.name,
              image: userForm.image || storeForm.logo || undefined,
              user: {
                name: userForm.name,
                image: userForm.image || storeForm.logo || undefined,
              },
            })
          } catch (sessionErr) {
            console.warn('Session update warning:', sessionErr)
          }
        }

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('profile-updated', {
              detail: { image: userForm.image || storeForm.logo },
            })
          )
        }

        fetchProfile()
      } else {
        if (isProfileOtpModalOpen) {
          setProfileOtpError(data.error || 'Kode OTP verifikasi tidak valid')
        }
        toast.error(data.error || 'Gagal menyimpan perubahan')
      }
    } catch (error) {
      console.error('Error saving profile:', error)
      toast.error('Terjadi kesalahan saat menyimpan')
    } finally {
      setSaving(false)
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Reset Password via OTP Handlers (Akun Pengelola)
  // ─────────────────────────────────────────────────────────────────────────────
  const handleStartResetPassword = async () => {
    const targetEmail = userForm.email?.trim()
    if (!targetEmail || !targetEmail.includes('@')) {
      toast.error('Alamat email akun tidak valid.')
      return
    }

    setResetError(null)
    setIsSendingResetOtp(true)
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request-otp',
          email: targetEmail,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        const errMsg = data.error || 'Gagal mengirim kode OTP ke email'
        setResetError(errMsg)
        toast.error(errMsg)
        return
      }

      setResetOtpMode(true)
      setIsResetOtpVerified(false)
      setResetOtp('')
      setResetNewPassword('')
      setResetConfirmPassword('')
      setResetCooldown(data.cooldownSeconds || 60)
      setResetCountdown(data.expiresInSeconds || 300)
      if (data.otpPreview) {
        setResetOtpPreview(data.otpPreview)
      }
      toast.success(
        `Kode OTP berhasil dikirim ke email ${data.maskedEmail || targetEmail}!`
      )
    } catch {
      const connErr = 'Terjadi kendala koneksi saat mengirim kode OTP.'
      setResetError(connErr)
      toast.error(connErr)
    } finally {
      setIsSendingResetOtp(false)
    }
  }

  const handleResendResetOtp = async () => {
    if (resetCooldown > 0 || isSendingResetOtp) return
    const targetEmail = userForm.email?.trim()
    if (!targetEmail) return

    setResetError(null)
    setIsSendingResetOtp(true)
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request-otp',
          email: targetEmail,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        const errMsg = data.error || 'Gagal mengirim ulang kode OTP'
        setResetError(errMsg)
        toast.error(errMsg)
        return
      }

      setResetCooldown(data.cooldownSeconds || 60)
      setResetCountdown(data.expiresInSeconds || 300)
      if (data.otpPreview) {
        setResetOtpPreview(data.otpPreview)
      }
      toast.success('Kode OTP baru telah dikirimkan ke email Anda!')
    } catch {
      toast.error('Gagal mengirim ulang kode OTP.')
    } finally {
      setIsSendingResetOtp(false)
    }
  }

  const handleVerifyResetOtp = async (codeToVerify?: string) => {
    const code = (codeToVerify || resetOtp).trim()
    if (code.length !== 6) {
      setResetError('Kode OTP harus terdiri dari 6 digit angka')
      return
    }

    const targetEmail = userForm.email?.trim()
    if (!targetEmail) return

    setResetError(null)
    setIsVerifyingResetOtp(true)
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify-otp',
          email: targetEmail,
          otp: code,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        const errMsg = data.error || 'Kode OTP tidak valid'
        setResetError(errMsg)
        toast.error(errMsg)
        return
      }

      setIsResetOtpVerified(true)
      toast.success(
        'Kode OTP terverifikasi! Silakan masukkan kata sandi baru di bawah.'
      )
    } catch {
      setResetError('Gagal memverifikasi OTP. Periksa koneksi Anda.')
    } finally {
      setIsVerifyingResetOtp(false)
    }
  }

  const handleSaveNewPasswordWithOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    setResetError(null)

    if (!isResetOtpVerified) {
      setResetError('Verifikasi kode OTP terlebih dahulu')
      return
    }

    if (resetNewPassword.length < 6) {
      setResetError('Password baru minimal 6 karakter')
      return
    }

    if (resetNewPassword !== resetConfirmPassword) {
      setResetError('Konfirmasi password tidak cocok')
      return
    }

    const targetEmail = userForm.email?.trim()
    if (!targetEmail) return

    setIsSavingNewPassword(true)
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset-password',
          email: targetEmail,
          otp: resetOtp.trim(),
          newPassword: resetNewPassword,
          confirmPassword: resetConfirmPassword,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        const errMsg = data.error || 'Gagal memperbarui kata sandi'
        setResetError(errMsg)
        toast.error(errMsg)
        return
      }

      toast.success('Kata sandi baru berhasil diperbarui!')
      setResetOtpMode(false)
      setIsResetOtpVerified(false)
      setResetOtp('')
      setResetNewPassword('')
      setResetConfirmPassword('')
      setResetOtpPreview(null)
      setUserForm((prev) => ({
        ...prev,
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      }))
    } catch {
      setResetError('Terjadi kendala saat menyimpan kata sandi baru.')
    } finally {
      setIsSavingNewPassword(false)
    }
  }

  const handleCancelResetOtpMode = () => {
    setResetOtpMode(false)
    setIsResetOtpVerified(false)
    setResetOtp('')
    setResetNewPassword('')
    setResetConfirmPassword('')
    setResetError(null)
  }

  // Upload Foto / Logo Toko (Store Logo)
  const handleStoreLogoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadingLogo(true)
    try {
      let fileToUpload = file
      try {
        fileToUpload = await validateAndCompressImage(file)
        if (file.size > 2 * 1024 * 1024) {
          toast.info(
            `Foto "${file.name}" otomatis dikompres ke ukuran optimal (< 2 MB).`
          )
        }
      } catch (valErr: unknown) {
        const msg =
          valErr instanceof Error
            ? valErr.message
            : 'Format foto harus JPG, JPEG, atau PNG.'
        toast.error(msg)
        return
      }

      const formData = new FormData()
      formData.append('file', fileToUpload)
      formData.append('folder', 'avatars')

      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      })

      if (res.ok) {
        const data = await res.json()
        setStoreForm((prev) => ({ ...prev, logo: data.url }))
        toast.success(
          'Foto logo toko berhasil diunggah. Klik "Simpan Perubahan" untuk menyimpan.'
        )
      } else {
        const errData = await res.json().catch(() => ({}))
        toast.error(errData.error || 'Gagal mengunggah foto toko')
      }
    } catch (error) {
      console.error('Error uploading store logo:', error)
      toast.error('Terjadi kesalahan saat upload foto toko')
    } finally {
      setUploadingLogo(false)
    }
  }

  // Upload Foto Banner Toko / Kampanye Promosi (Store Banner)
  const handleStoreBannerUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    handleGenericBannerUpload(e, 'banner', 'Banner Promosi', setUploadingBanner)
  }
  void handleStoreBannerUpload

  // Upload Generic Banner (Hero Desktop, Hero Mobile, Banner Kampanye, Secondary Banner)
  const handleGenericBannerUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'heroImage' | 'heroMobileImage' | 'banner' | 'secondaryBanner',
    label: string,
    setLoadingState: (loading: boolean) => void
  ) => {
    const file = e.target.files?.[0]
    if (!file) return

    setLoadingState(true)
    const toastId = toast.loading(`Mengunggah ${label}...`)
    try {
      let fileToUpload = file
      try {
        fileToUpload = await validateAndCompressImage(file)
        if (file.size > 2 * 1024 * 1024) {
          toast.info(
            `Banner "${file.name}" otomatis dikompres ke ukuran optimal (< 2 MB).`
          )
        }
      } catch (valErr: unknown) {
        const msg =
          valErr instanceof Error
            ? valErr.message
            : 'Format banner harus JPG, JPEG, atau PNG.'
        toast.error(msg, { id: toastId })
        return
      }

      const formData = new FormData()
      formData.append('file', fileToUpload)
      formData.append('folder', 'banners')

      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      })

      if (res.ok) {
        const data = await res.json()
        setStoreForm((prev) => ({ ...prev, [field]: data.url }))
        toast.success(
          `${label} berhasil diunggah! Klik "Simpan Perubahan" untuk menerapkan.`,
          { id: toastId }
        )
      } else {
        const errData = await res.json().catch(() => ({}))
        toast.error(errData.error || `Gagal mengunggah ${label}`, {
          id: toastId,
        })
      }
    } catch (error) {
      console.error(`Error uploading ${label}:`, error)
      toast.error(`Terjadi kesalahan saat upload ${label}`, { id: toastId })
    } finally {
      setLoadingState(false)
    }
  }

  // Upload Foto Profil Pengelola (User Avatar)
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadingUserImage(true)
    try {
      let fileToUpload = file
      try {
        fileToUpload = await validateAndCompressImage(file)
        if (file.size > 2 * 1024 * 1024) {
          toast.info(
            `Foto "${file.name}" otomatis dikompres ke ukuran optimal (< 2 MB).`
          )
        }
      } catch (valErr: unknown) {
        const msg =
          valErr instanceof Error
            ? valErr.message
            : 'Format foto harus JPG, JPEG, atau PNG.'
        toast.error(msg)
        return
      }

      const formData = new FormData()
      formData.append('file', fileToUpload)
      formData.append('folder', 'avatars')

      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      })

      if (res.ok) {
        const data = await res.json()
        setUserForm((prev) => ({ ...prev, image: data.url }))
        toast.success(
          'Foto profil berhasil diunggah. Klik "Simpan Perubahan" untuk menyimpan.'
        )
      } else {
        const errData = await res.json().catch(() => ({}))
        toast.error(errData.error || 'Gagal mengunggah foto')
      }
    } catch (error) {
      console.error('Error uploading image:', error)
      toast.error('Terjadi kesalahan saat upload')
    } finally {
      setUploadingUserImage(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <BrandLottieLoader
          size={80}
          variant="ag"
          label="Memuat pengaturan..."
        />
      </div>
    )
  }

  return (
    <div
      className="mx-auto max-w-6xl space-y-5 pb-16 pt-1"
      suppressHydrationWarning
    >
      {/* ========================================================================= */}
      {/* 1. TOP CONTROL PANEL (Role-Adaptive Switcher & Save Button)               */}
      {/* ========================================================================= */}
      <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        {/* Left: Section Badge / Single Tab for Platform Admin */}
        <div className="shadow-2xs flex items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {isStoreAdmin ? (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('STORE')}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all duration-200 ${
                  activeTab === 'STORE'
                    ? 'shadow-2xs bg-orange-50 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Store className="h-3.5 w-3.5 text-orange-500" />
                <span>Profil Toko & PT Cabang</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('STORE_PAGE')}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all duration-200 ${
                  activeTab === 'STORE_PAGE'
                    ? 'shadow-2xs bg-orange-50 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-orange-500" />
                <span>Halaman Detail Toko</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ADMIN')}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all duration-200 ${
                  activeTab === 'ADMIN'
                    ? 'shadow-2xs bg-orange-50 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <User className="h-3.5 w-3.5 text-orange-500" />
                <span>Akun Pengelola</span>
              </button>
            </>
          ) : (
            <div className="shadow-2xs inline-flex items-center gap-2 rounded-xl bg-orange-50 px-4 py-2 text-xs font-bold text-orange-600 dark:bg-orange-950/40 dark:text-orange-400">
              <User className="h-3.5 w-3.5 text-orange-500" />
              <span>Profil Akun</span>
            </div>
          )}
        </div>

        {/* Right: Save CTA Button (Action Orange Pill) */}
        <button
          type="button"
          onClick={() => handleSave()}
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-orange-500 px-5 py-2.5 text-xs font-bold text-white shadow-sm shadow-orange-500/25 transition-all hover:bg-orange-600 active:scale-95 disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Save className="h-3.5 w-3.5 stroke-[2.5]" />
          )}
          <span>Simpan Perubahan</span>
        </button>
      </div>

      <form onSubmit={(e) => handleSave(e)} className="space-y-5">
        {/* Mobile View: Simple & Clean with matching palette */}
        <div className="space-y-4 md:hidden">
          {/* Card Profil Toko Header Mobile */}
          <div className="shadow-2xs rounded-3xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-3.5">
              <div className="relative shrink-0">
                {storeForm.logo ? (
                  <img
                    src={storeForm.logo}
                    alt={storeForm.storeName}
                    className="h-14 w-14 rounded-2xl border border-slate-200 object-cover dark:border-slate-700"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-orange-200/60 bg-orange-100/80 text-xl font-bold text-orange-700 dark:border-orange-800/40 dark:bg-orange-950/60 dark:text-orange-300">
                    {(storeForm.storeName || 'T').charAt(0).toUpperCase()}
                  </div>
                )}
                <label
                  htmlFor="store-logo-upload-mobile"
                  className="absolute -bottom-1 -right-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-white bg-orange-500 text-white shadow-sm"
                >
                  <Camera className="h-3 w-3" />
                  <input
                    id="store-logo-upload-mobile"
                    type="file"
                    accept="image/jpeg,image/png"
                    className="hidden"
                    disabled={uploadingLogo}
                    onChange={handleStoreLogoUpload}
                  />
                </label>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {storeForm.storeName || 'Toko Cabang Resmi'}
                  </h3>
                </div>
                <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {storeForm.companyName}
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-orange-200/60 bg-orange-50 px-2 py-0.5 text-[9px] font-semibold text-orange-700 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-300">
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    <span>Terverifikasi</span>
                  </span>
                  {storeForm.whatsapp && (
                    <span className="text-[10px] text-slate-400">
                      WA: {storeForm.whatsapp}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Card Identitas Toko & Legalitas Mobile */}
          <div className="shadow-2xs space-y-3.5 rounded-3xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-50 text-orange-600 dark:bg-orange-950/50">
                <Building2 className="h-3.5 w-3.5" />
              </div>
              <h4 className="text-xs font-bold text-slate-950 dark:text-white">
                Identitas Toko & PT
              </h4>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  Nama Toko Cabang *
                </label>
                <input
                  type="text"
                  value={storeForm.storeName}
                  onChange={(e) =>
                    setStoreForm({ ...storeForm, storeName: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200/90 bg-slate-50/50 px-3.5 py-2 font-medium outline-none focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  Nama Badan Usaha (PT) *
                </label>
                <input
                  type="text"
                  value={storeForm.companyName}
                  onChange={(e) =>
                    setStoreForm({ ...storeForm, companyName: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200/90 bg-slate-50/50 px-3.5 py-2 font-medium outline-none focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  Nomor Telepon Toko *
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  value={storeForm.whatsapp}
                  onChange={(e) => {
                    const norm = normalizeToLocalPhone(e.target.value)
                    setStoreForm({
                      ...storeForm,
                      whatsapp: norm,
                      phone: norm,
                    })
                  }}
                  className="w-full rounded-xl border border-slate-200/90 bg-slate-50/50 px-3.5 py-2 font-medium outline-none focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  Slogan / Tagline
                </label>
                <input
                  type="text"
                  value={storeForm.tagline}
                  onChange={(e) =>
                    setStoreForm({ ...storeForm, tagline: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200/90 bg-slate-50/50 px-3.5 py-2 font-medium outline-none focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  NPWP Badan Usaha
                </label>
                <input
                  type="text"
                  value={storeForm.taxId}
                  onChange={(e) =>
                    setStoreForm({ ...storeForm, taxId: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200/90 bg-slate-50/50 px-3.5 py-2 font-mono font-medium outline-none focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
          </div>

          {/* Card Alamat Fisik Mobile */}
          <div className="shadow-2xs space-y-3.5 rounded-3xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-900/50">
                <MapPin className="h-3.5 w-3.5" />
              </div>
              <h4 className="text-xs font-bold text-slate-950 dark:text-white">
                Alamat Fisik Toko
              </h4>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  Alamat Lengkap Toko / Mall *
                </label>
                <textarea
                  rows={2}
                  value={storeForm.address}
                  onChange={(e) =>
                    setStoreForm({ ...storeForm, address: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200/90 bg-slate-50/50 px-3.5 py-2 font-medium outline-none focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-600 dark:text-slate-400">
                    Kota / Wilayah *
                  </label>
                  <input
                    type="text"
                    value={storeForm.city}
                    onChange={(e) =>
                      setStoreForm({ ...storeForm, city: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200/90 bg-slate-50/50 px-3.5 py-2 font-medium outline-none focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-600 dark:text-slate-400">
                    Provinsi *
                  </label>
                  <input
                    type="text"
                    value={storeForm.province}
                    onChange={(e) =>
                      setStoreForm({ ...storeForm, province: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200/90 bg-slate-50/50 px-3.5 py-2 font-medium outline-none focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Card Rekening Bank PT Mobile */}
          <div className="shadow-2xs space-y-3.5 rounded-3xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-50 text-orange-600 dark:bg-orange-950/50">
                <Landmark className="h-3.5 w-3.5" />
              </div>
              <h4 className="text-xs font-bold text-slate-950 dark:text-white">
                Rekening Bank PT
              </h4>
            </div>

            <div className="shadow-xs relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-950 to-slate-950 p-4 text-white">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-300">
                  {storeForm.bankName || 'BANK CENTRAL ASIA (BCA)'}
                </span>
                <Landmark className="h-3.5 w-3.5 text-slate-300/80" />
              </div>
              <p className="my-2 font-mono text-lg font-bold tracking-widest text-white">
                {storeForm.accountNumber || '5270918234'}
              </p>
              <p className="truncate text-[10px] uppercase text-slate-300">
                {storeForm.accountName ||
                  storeForm.companyName ||
                  'PT GADGET JAYA SENTOSA'}
              </p>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  Nama Bank *
                </label>
                <input
                  type="text"
                  value={storeForm.bankName}
                  onChange={(e) =>
                    setStoreForm({ ...storeForm, bankName: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200/90 bg-slate-50/50 px-3.5 py-2 font-medium outline-none focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  Nomor Rekening Bank *
                </label>
                <input
                  type="text"
                  value={storeForm.accountNumber}
                  onChange={(e) =>
                    setStoreForm({
                      ...storeForm,
                      accountNumber: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-slate-200/90 bg-slate-50/50 px-3.5 py-2 font-mono font-medium outline-none focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  Nama Pemilik Rekening *
                </label>
                <input
                  type="text"
                  value={storeForm.accountName}
                  onChange={(e) =>
                    setStoreForm({ ...storeForm, accountName: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200/90 bg-slate-50/50 px-3.5 py-2 font-medium outline-none focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Desktop View: Sesuai Screenshot Pengguna (hidden di mobile, md:block) */}
        <div className="hidden space-y-5 md:block">
          {/* ========================================================================= */}
          {/* VIEW 1: STORE ADMIN ONLY (Profil Toko Cabang & Legalitas PT)              */}
          {/* ========================================================================= */}
          {isStoreAdmin && activeTab === 'STORE' && (
            <div className="space-y-5">
              {/* Store Hero Summary Bento Card */}
              <div className="shadow-2xs rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 sm:p-7">
                <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-4">
                    <div className="group relative shrink-0">
                      {storeForm.logo ? (
                        <img
                          src={storeForm.logo}
                          alt={storeForm.storeName}
                          className="shadow-2xs h-16 w-16 rounded-2xl border-2 border-slate-200 object-cover dark:border-slate-700 sm:h-20 sm:w-20 sm:rounded-3xl"
                        />
                      ) : (
                        <div className="shadow-2xs flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-orange-200/60 bg-orange-100/80 text-2xl font-bold text-orange-700 dark:border-orange-800/40 dark:bg-orange-950/60 dark:text-orange-300 sm:h-20 sm:w-20 sm:rounded-3xl sm:text-3xl">
                          {(storeForm.storeName || 'T').charAt(0).toUpperCase()}
                        </div>
                      )}

                      {/* Upload Overlay Button on avatar */}
                      <label
                        htmlFor="store-logo-upload"
                        title="Unggah Foto Profil / Logo Toko"
                        className="absolute -bottom-1 -right-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-orange-500 text-white shadow-md transition-all hover:bg-orange-600 active:scale-95 dark:border-slate-900 sm:h-8 sm:w-8"
                      >
                        {uploadingLogo ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Camera className="h-3.5 w-3.5" />
                        )}
                        <input
                          id="store-logo-upload"
                          type="file"
                          accept="image/jpeg,image/png"
                          className="hidden"
                          disabled={uploadingLogo}
                          onChange={handleStoreLogoUpload}
                        />
                      </label>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white sm:text-lg">
                          {storeForm.storeName || 'Toko Cabang Resmi'}
                        </h2>
                        <span className="inline-flex items-center gap-1 rounded-full border border-orange-200/60 bg-orange-50 px-2.5 py-0.5 text-[10px] font-semibold text-orange-700 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-300">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>Badan Usaha Terverifikasi</span>
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {storeForm.companyName} • {storeForm.city},{' '}
                        {storeForm.province}
                      </p>
                      <div className="flex items-center gap-2 pt-0.5">
                        <label
                          htmlFor="store-logo-upload"
                          className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-orange-600 underline-offset-2 transition hover:text-orange-700 hover:underline dark:text-orange-400"
                        >
                          <Camera className="h-3 w-3" />
                          <span>
                            {storeForm.logo
                              ? 'Ganti Foto / Logo Toko'
                              : 'Upload Foto Toko'}
                          </span>
                        </label>
                        {storeForm.logo && (
                          <>
                            <span className="text-slate-300 dark:text-slate-700">
                              •
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setStoreForm((prev) => ({ ...prev, logo: '' }))
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 transition hover:text-slate-800"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Hapus</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {storeForm.whatsapp && (
                    <a
                      href={`https://wa.me/${storeForm.whatsapp.replace(/[^0-9]/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shadow-2xs inline-flex shrink-0 items-center gap-1.5 rounded-full border border-orange-200/90 bg-orange-50 px-4 py-2 text-xs font-bold text-orange-700 transition hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-300"
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-orange-600" />
                      <span>Hotline WA: {storeForm.whatsapp}</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Grid 2 Bento Columns for Store Admin */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Left Column (8 cols): Legalitas PT & Lokasi Toko */}
                <div className="space-y-5 lg:col-span-8">
                  {/* 1. Legalitas & Identitas Toko */}
                  <div className="shadow-2xs space-y-5 rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 sm:p-7">
                    <div className="flex items-center gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-orange-600 dark:bg-orange-950/50">
                        <Building2 className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                          Identitas Toko & Badan Usaha PT
                        </h3>
                        <p className="text-xs text-slate-400">
                          Legalitas cabang yang tertera pada faktur resmi dan
                          profil pembeli.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Nama Toko Cabang *
                        </label>
                        <input
                          type="text"
                          value={storeForm.storeName}
                          onChange={(e) =>
                            setStoreForm({
                              ...storeForm,
                              storeName: e.target.value,
                            })
                          }
                          placeholder="misal: Affiliate Gadget - Roxy Mas Jakarta"
                          className="w-full rounded-2xl border border-slate-200/90 bg-white px-4 py-2.5 font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Nama Badan Usaha (PT) *
                        </label>
                        <input
                          type="text"
                          value={storeForm.companyName}
                          onChange={(e) =>
                            setStoreForm({
                              ...storeForm,
                              companyName: e.target.value,
                            })
                          }
                          placeholder="misal: PT Gadget Jaya Sentosa"
                          className="w-full rounded-2xl border border-slate-200/90 bg-white px-4 py-2.5 font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Slogan / Tagline Toko
                        </label>
                        <input
                          type="text"
                          value={storeForm.tagline}
                          onChange={(e) =>
                            setStoreForm({
                              ...storeForm,
                              tagline: e.target.value,
                            })
                          }
                          placeholder="misal: Pusat Gadget Resmi & Servis Kilat Roxy Mas"
                          className="w-full rounded-2xl border border-slate-200/90 bg-white px-4 py-2.5 font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Nomor Telepon Toko *
                        </label>
                        <input
                          type="tel"
                          inputMode="tel"
                          value={storeForm.whatsapp}
                          onChange={(e) => {
                            const norm = normalizeToLocalPhone(e.target.value)
                            setStoreForm({
                              ...storeForm,
                              whatsapp: norm,
                              phone: norm,
                            })
                          }}
                          placeholder="misal: 081288997701"
                          className="w-full rounded-2xl border border-slate-200/90 bg-white px-4 py-2.5 font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          required
                        />
                      </div>

                      <div className="space-y-1.5 sm:col-span-2">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Deskripsi Profil Toko
                        </label>
                        <textarea
                          rows={2}
                          value={storeForm.description}
                          onChange={(e) =>
                            setStoreForm({
                              ...storeForm,
                              description: e.target.value,
                            })
                          }
                          placeholder="misal: Melayani penjualan gadget original resmi bergaransi 30 hari tukar unit baru dan servis layar kilat langsung di tempat."
                          className="w-full rounded-2xl border border-slate-200/90 bg-white px-4 py-2.5 font-medium leading-relaxed outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                      </div>

                      <div className="space-y-1.5 sm:col-span-2">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          NPWP Badan Usaha (PT)
                        </label>
                        <input
                          type="text"
                          value={storeForm.taxId}
                          onChange={(e) =>
                            setStoreForm({
                              ...storeForm,
                              taxId: e.target.value,
                            })
                          }
                          placeholder="misal: 01.428.910.4-015.000"
                          className="w-full rounded-2xl border border-slate-200/90 bg-white px-4 py-2.5 font-mono font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 2. Alamat Fisik Toko & Titik GPS */}
                  <div className="shadow-2xs space-y-5 rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 sm:p-7">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-900/50">
                          <MapPin className="h-4 w-4" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                            Alamat Fisik Toko &amp; Logistik Penjemputan
                          </h3>
                          <p className="text-xs text-slate-400">
                            Lokasi titik penjemputan paket kurir JNE, Gojek
                            Instant &amp; arah Google Maps.
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleDetectStoreGps}
                        disabled={isDetectingGps}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100/70 px-3.5 py-1.5 text-[11px] font-bold text-slate-800 transition hover:bg-slate-100 active:scale-95 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-300"
                      >
                        {isDetectingGps ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Crosshair className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {isDetectingGps
                            ? 'Mendeteksi...'
                            : 'Ambil Lokasi Terkini (GPS)'}
                        </span>
                      </button>
                    </div>

                    {/* Interactive Map Picker */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-slate-600 dark:text-slate-400">
                          Pin Lokasi Toko di Peta
                        </span>
                        {storeForm.latitude !== null &&
                          storeForm.longitude !== null && (
                            <div className="flex items-center gap-2">
                              <span className="rounded-full bg-orange-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-orange-700 dark:bg-orange-950/40 dark:text-orange-300">
                                {storeForm.latitude.toFixed(5)},{' '}
                                {storeForm.longitude.toFixed(5)}
                              </span>
                              <a
                                href={`https://maps.google.com/?q=${storeForm.latitude},${storeForm.longitude}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-bold text-slate-700 hover:underline dark:text-slate-400"
                              >
                                Cek Google Maps &#8599;
                              </a>
                            </div>
                          )}
                      </div>
                      <AddressMapPicker
                        initialLat={storeForm.latitude ?? undefined}
                        initialLng={storeForm.longitude ?? undefined}
                        onLocationSelect={applyGeocodedLocation}
                        height="220px"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                      <div className="space-y-1.5 sm:col-span-2">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Alamat Lengkap Toko / Mall / Jalan / RT-RW *
                        </label>
                        <textarea
                          rows={3}
                          value={storeForm.address}
                          onChange={(e) =>
                            setStoreForm({
                              ...storeForm,
                              address: e.target.value,
                            })
                          }
                          placeholder="Nama Gedung/Mall, Lantai, Nomor Ruko/Kios, Nama Jalan, No. Rumah, RT/RW, dan Patokan..."
                          className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 font-medium leading-relaxed outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <SearchableCombobox
                          label="Provinsi *"
                          placeholder="Pilih Provinsi"
                          searchPlaceholder="Cari provinsi..."
                          options={provinceList}
                          value={storeForm.province}
                          onChange={handleProvinceChange}
                          isLoading={loadingProvinces}
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <SearchableCombobox
                          label="Kota / Kabupaten *"
                          placeholder="Pilih Kota / Kabupaten"
                          searchPlaceholder="Cari kota/kabupaten..."
                          options={cityList}
                          value={storeForm.city}
                          onChange={handleCityChange}
                          isLoading={loadingCities}
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <SearchableCombobox
                          label="Kecamatan"
                          placeholder="Pilih Kecamatan"
                          searchPlaceholder="Cari kecamatan..."
                          options={districtList}
                          value={storeForm.district}
                          onChange={handleDistrictChange}
                          isLoading={loadingDistricts}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <SearchableCombobox
                          label="Kelurahan / Desa"
                          placeholder="Pilih Kelurahan / Desa"
                          searchPlaceholder="Cari kelurahan/desa..."
                          options={villageList}
                          value={storeForm.village}
                          onChange={handleVillageChange}
                          isLoading={loadingVillages}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Kode Pos
                        </label>
                        <input
                          type="text"
                          value={storeForm.postalCode || ''}
                          onChange={(e) =>
                            setStoreForm({
                              ...storeForm,
                              postalCode: e.target.value,
                            })
                          }
                          placeholder="misal: 12950"
                          className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 font-mono font-medium outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1.5">
                          <label className="font-bold text-slate-700 dark:text-slate-300">
                            Latitude (GPS)
                          </label>
                          <input
                            type="text"
                            value={
                              storeForm.latitude !== null
                                ? String(storeForm.latitude)
                                : ''
                            }
                            onChange={(e) => {
                              const v = e.target.value.trim()
                              setStoreForm({
                                ...storeForm,
                                latitude:
                                  v === '' || isNaN(Number(v))
                                    ? null
                                    : Number(v),
                              })
                            }}
                            placeholder="-6.23074"
                            className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2.5 font-mono font-medium outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="font-bold text-slate-700 dark:text-slate-300">
                            Longitude (GPS)
                          </label>
                          <input
                            type="text"
                            value={
                              storeForm.longitude !== null
                                ? String(storeForm.longitude)
                                : ''
                            }
                            onChange={(e) => {
                              const v = e.target.value.trim()
                              setStoreForm({
                                ...storeForm,
                                longitude:
                                  v === '' || isNaN(Number(v))
                                    ? null
                                    : Number(v),
                              })
                            }}
                            placeholder="106.82154"
                            className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2.5 font-mono font-medium outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column (4 cols): Rekening Bank Mandiri Cabang PT */}
                <div className="space-y-5 lg:col-span-4">
                  <div className="shadow-2xs space-y-5 rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-orange-600 dark:bg-orange-950/50">
                        <Landmark className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                          Rekening Bank PT
                        </h3>
                        <p className="text-[11px] text-slate-400">
                          Penampungan pencairan transaksi
                        </p>
                      </div>
                    </div>

                    {/* Bank Mandiri Visual Card */}
                    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-950 to-slate-950 p-5 text-white shadow-md">
                      <div className="absolute right-0 top-0 -mr-6 -mt-6 h-28 w-28 rounded-full bg-slate-700/10 blur-xl" />
                      <div className="relative z-10 space-y-4">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-black uppercase tracking-wider text-slate-300">
                            {storeForm.bankName || 'BANK MANDIRI'}
                          </span>
                          <Landmark className="h-4 w-4 text-slate-300/80" />
                        </div>
                        <p className="font-mono text-xl font-black tracking-widest text-white">
                          {storeForm.accountNumber || '•••• •••• ••••'}
                        </p>
                        <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[10px]">
                          <div>
                            <p className="text-[9px] uppercase tracking-wider text-slate-400">
                              PEMILIK REKENING
                            </p>
                            <p className="max-w-[160px] truncate font-bold uppercase text-white">
                              {storeForm.accountName ||
                                storeForm.companyName ||
                                'PT TERDAFTAR'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="inline-block h-4 w-4 rounded-full bg-orange-400/80" />
                            <span className="-ml-2 inline-block h-4 w-4 rounded-full bg-slate-400/80" />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3.5 text-xs">
                      <div className="space-y-1">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Nama Bank *
                        </label>
                        <input
                          type="text"
                          value={storeForm.bankName}
                          onChange={(e) =>
                            setStoreForm({
                              ...storeForm,
                              bankName: e.target.value,
                            })
                          }
                          placeholder="misal: Bank Central Asia (BCA)"
                          className="w-full rounded-2xl border border-slate-200/90 bg-white px-4 py-2.5 font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          required
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Nomor Rekening Bank *
                        </label>
                        <input
                          type="text"
                          value={storeForm.accountNumber}
                          onChange={(e) =>
                            setStoreForm({
                              ...storeForm,
                              accountNumber: e.target.value,
                            })
                          }
                          placeholder="misal: 5270918234"
                          className="w-full rounded-2xl border border-slate-200/90 bg-white px-4 py-2.5 font-mono font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          required
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Nama Pemilik Rekening (a.n. PT) *
                        </label>
                        <input
                          type="text"
                          value={storeForm.accountName}
                          onChange={(e) =>
                            setStoreForm({
                              ...storeForm,
                              accountName: e.target.value,
                            })
                          }
                          placeholder="misal: PT Gadget Jaya Sentosa"
                          className="w-full rounded-2xl border border-slate-200/90 bg-white px-4 py-2.5 font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          required
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* VIEW 1B: STORE ADMIN ONLY (Kustomisasi Halaman Detail Toko Publik)         */}
        {/* ========================================================================= */}
        {isStoreAdmin && activeTab === 'STORE_PAGE' && (
          <div className="space-y-6">
            {/* Top Bar Summary & Direct Link */}
            <div className="shadow-2xs flex flex-col items-start justify-between gap-4 rounded-3xl border border-slate-200/80 bg-gradient-to-br from-white via-slate-50 to-orange-50/30 p-6 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:p-7">
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-orange-500 text-white shadow-md shadow-orange-500/20">
                  <LayoutTemplate className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-950 dark:text-white sm:text-lg">
                      Kustomisasi Halaman Detail Toko
                    </h2>
                    <span className="rounded-full border border-slate-200/60 bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-300">
                      Tampilan Publik Dinamis
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Atur visual hero banner, kampanye promosi, dan banner servis
                    toko Anda di halaman profil publik{' '}
                    <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      /toko/{storeSlug || '...'}
                    </span>
                    .
                  </p>
                </div>
              </div>

              {storeSlug && (
                <a
                  href={`/toko/${storeSlug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shadow-2xs inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 transition hover:border-orange-300 hover:bg-orange-50/50 hover:text-orange-600 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Eye className="h-3.5 w-3.5 text-orange-500" />
                  <span>Lihat Halaman Toko</span>
                  <ExternalLink className="h-3 w-3 text-slate-400" />
                </a>
              )}
            </div>

            {/* 1. Hero Banner Utama (Desktop & Mobile) */}
            <div className="shadow-2xs space-y-5 rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 sm:p-7">
              <div className="flex items-center gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-orange-600 dark:bg-orange-950/50">
                  <Monitor className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                    1. Hero Banner Utama (Bagian Teratas Halaman Toko)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Banner flagship layar penuh (100vh) yang tampil di bagian
                    paling atas saat pembeli membuka halaman toko.
                  </p>
                </div>
              </div>

              {/* Pilihan Produk Unggulan Hero */}
              <div className="space-y-2 rounded-2xl border border-orange-200/80 bg-orange-50/40 p-4 dark:border-orange-900/40 dark:bg-orange-950/20">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-orange-600 dark:text-orange-400" />
                  <label className="text-xs font-bold text-slate-900 dark:text-white">
                    Pilih Produk Unggulan yang Tampil di Hero
                  </label>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pilih produk dari katalog tokomu. Harga hero (&quot;Mulai Rp
                  ...&quot;), link tombol &quot;Beli Sekarang&quot;, dan foto
                  produk otomatis menyesuaikan dengan produk yang dipilih.
                </p>
                <select
                  value={storeForm.heroProductId}
                  onChange={(e) =>
                    setStoreForm({
                      ...storeForm,
                      heroProductId: e.target.value,
                    })
                  }
                  className="shadow-2xs w-full rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 outline-none transition focus:border-orange-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="">
                    -- Otomatis (Produk Terlaris / Unggulan Toko) --
                  </option>
                  {storeProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — Rp{' '}
                      {Number(p.price || 0).toLocaleString('id-ID')}{' '}
                      {p.brand ? `(${p.brand})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Grid 2 Slot: Desktop Hero & Mobile Hero */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                {/* Desktop Hero Image */}
                <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                        Banner Hero Desktop (16:9 / Full Viewport)
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        Ditampilkan di laptop & komputer desktop.
                      </p>
                    </div>
                    <label
                      htmlFor="hero-desktop-upload"
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-slate-800 active:scale-95 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                    >
                      {uploadingHeroDesktop ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Upload className="h-3 w-3" />
                      )}
                      <span>{storeForm.heroImage ? 'Ganti' : 'Upload'}</span>
                      <input
                        id="hero-desktop-upload"
                        type="file"
                        accept="image/jpeg,image/png"
                        className="hidden"
                        disabled={uploadingHeroDesktop}
                        onChange={(e) =>
                          handleGenericBannerUpload(
                            e,
                            'heroImage',
                            'Hero Banner Desktop',
                            setUploadingHeroDesktop
                          )
                        }
                      />
                    </label>
                  </div>

                  {storeForm.heroImage ? (
                    <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
                      <img
                        src={storeForm.heroImage}
                        alt="Hero Desktop"
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setStoreForm((prev) => ({ ...prev, heroImage: '' }))
                        }
                        className="backdrop-blur-xs absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-slate-900/80 px-2 py-1 text-[10px] font-semibold text-white transition hover:bg-slate-900"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex aspect-[16/9] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white text-center dark:border-slate-800 dark:bg-slate-900/50">
                      <Monitor className="mb-1.5 h-6 w-6 text-slate-300" />
                      <p className="text-[11px] font-medium text-slate-500">
                        Default: Foto Flagship Galaxy Fold & Flip
                      </p>
                    </div>
                  )}

                  <input
                    type="url"
                    value={storeForm.heroImage}
                    onChange={(e) =>
                      setStoreForm({ ...storeForm, heroImage: e.target.value })
                    }
                    placeholder="Atau URL gambar desktop (misal: https://...)"
                    className="w-full rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs font-medium outline-none transition focus:border-orange-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                {/* Mobile Hero Image */}
                <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                        Banner Hero Mobile (Portrait / Square)
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        Ditampilkan di smartphone iOS & Android.
                      </p>
                    </div>
                    <label
                      htmlFor="hero-mobile-upload"
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-slate-800 active:scale-95 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                    >
                      {uploadingHeroMobile ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Upload className="h-3 w-3" />
                      )}
                      <span>
                        {storeForm.heroMobileImage ? 'Ganti' : 'Upload'}
                      </span>
                      <input
                        id="hero-mobile-upload"
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingHeroMobile}
                        onChange={(e) =>
                          handleGenericBannerUpload(
                            e,
                            'heroMobileImage',
                            'Hero Banner Mobile',
                            setUploadingHeroMobile
                          )
                        }
                      />
                    </label>
                  </div>

                  {storeForm.heroMobileImage ? (
                    <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
                      <img
                        src={storeForm.heroMobileImage}
                        alt="Hero Mobile"
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setStoreForm((prev) => ({
                            ...prev,
                            heroMobileImage: '',
                          }))
                        }
                        className="backdrop-blur-xs absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-slate-900/80 px-2 py-1 text-[10px] font-semibold text-white transition hover:bg-slate-900"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex aspect-[16/9] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white text-center dark:border-slate-800 dark:bg-slate-900/50">
                      <Smartphone className="mb-1.5 h-6 w-6 text-slate-300" />
                      <p className="text-[11px] font-medium text-slate-500">
                        Default: Foto Mobile Galaxy Fold & Flip
                      </p>
                    </div>
                  )}

                  <input
                    type="url"
                    value={storeForm.heroMobileImage}
                    onChange={(e) =>
                      setStoreForm({
                        ...storeForm,
                        heroMobileImage: e.target.value,
                      })
                    }
                    placeholder="Atau URL gambar mobile (misal: https://...)"
                    className="w-full rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs font-medium outline-none transition focus:border-orange-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              {/* Copywriting Hero Form */}
              <div className="space-y-3 pt-2">
                <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Teks Headline & Deskripsi Hero (Opsional — Otomatis membaca
                  produk unggulan jika dikosongkan)
                </h4>
                <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="font-semibold text-slate-600 dark:text-slate-400">
                      Kicker / Kategori Hero
                    </label>
                    <input
                      type="text"
                      value={storeForm.heroSubtitle}
                      onChange={(e) =>
                        setStoreForm({
                          ...storeForm,
                          heroSubtitle: e.target.value,
                        })
                      }
                      placeholder="misal: SAMSUNG OFFICIAL / GALAXY AI IS HERE"
                      className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 font-medium outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-semibold text-slate-600 dark:text-slate-400">
                      Headline / Judul Produk Hero
                    </label>
                    <input
                      type="text"
                      value={storeForm.heroTitle}
                      onChange={(e) =>
                        setStoreForm({
                          ...storeForm,
                          heroTitle: e.target.value,
                        })
                      }
                      placeholder="misal: Galaxy Z Fold8 | Fold8 | Flip8"
                      className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 font-medium outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="font-semibold text-slate-600 dark:text-slate-400">
                      Deskripsi Promosi Hero
                    </label>
                    <textarea
                      rows={2}
                      value={storeForm.heroDescription}
                      onChange={(e) =>
                        setStoreForm({
                          ...storeForm,
                          heroDescription: e.target.value,
                        })
                      }
                      placeholder="misal: Eksplorasi kemewahan smartphone lipat generasi terdepan di gerai resmi kami dengan jaminan garansi 30 hari ganti unit baru."
                      className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 font-medium leading-relaxed outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Banner Kampanye Promosi (Editorial 1 - Tengah) */}
            <div className="shadow-2xs space-y-5 rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 sm:p-7">
              <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-900/50">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                      2. Banner Kampanye Promosi (Editorial 1 - Bagian Tengah)
                    </h3>
                    <p className="text-xs text-slate-400">
                      Banner besar editorial yang muncul saat pembeli menelusuri
                      bagian tengah halaman toko.
                    </p>
                  </div>
                </div>
                <label
                  htmlFor="store-campaign-banner-upload"
                  className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 active:scale-95 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                >
                  {uploadingBanner ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {storeForm.banner ? 'Ganti Banner' : 'Upload Banner Baru'}
                  </span>
                  <input
                    id="store-campaign-banner-upload"
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingBanner}
                    onChange={(e) =>
                      handleGenericBannerUpload(
                        e,
                        'banner',
                        'Banner Kampanye Toko',
                        setUploadingBanner
                      )
                    }
                  />
                </label>
              </div>

              {/* Pilihan Produk Target Beli Kampanye */}
              <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-100/40 p-4 dark:border-slate-700/40 dark:bg-slate-900/20">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="h-4 w-4 text-slate-700 dark:text-slate-400" />
                  <label className="text-xs font-bold text-slate-900 dark:text-white">
                    Pilih Produk yang Dibeli pada Tombol &quot;Beli
                    Sekarang&quot;
                  </label>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pilih produk target yang akan langsung dibuka pembeli saat
                  menekan tombol &quot;Beli Sekarang&quot; pada banner kampanye
                  promosi ini.
                </p>
                <select
                  value={storeForm.campaignProductId}
                  onChange={(e) =>
                    setStoreForm({
                      ...storeForm,
                      campaignProductId: e.target.value,
                    })
                  }
                  className="shadow-2xs w-full rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 outline-none transition focus:border-orange-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="">
                    -- Arahkan ke Koleksi Produk Toko (#katalog-produk) --
                  </option>
                  {storeProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — Rp{' '}
                      {Number(p.price || 0).toLocaleString('id-ID')}{' '}
                      {p.brand ? `(${p.brand})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Banner Preview or Empty State */}
              {storeForm.banner ? (
                <div className="relative aspect-[21/9] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
                  <img
                    src={storeForm.banner}
                    alt="Banner Kampanye"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 flex items-end justify-between bg-gradient-to-t from-black/60 via-transparent to-transparent p-4">
                    <span className="text-xs font-semibold text-white/90">
                      Banner Aktif Kampanye Toko
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setStoreForm((prev) => ({ ...prev, banner: '' }))
                      }
                      className="backdrop-blur-xs inline-flex items-center gap-1 rounded-lg bg-slate-900/80 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-slate-900"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 py-8 text-center dark:border-slate-800 dark:bg-slate-950/40">
                  <Sparkles className="mb-2 h-7 w-7 text-slate-300" />
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Belum ada banner promosi khusus yang diunggah
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Halaman toko akan menampilkan banner editorial Galaxy S26
                    Series secara otomatis.
                  </p>
                </div>
              )}

              <input
                type="url"
                value={storeForm.banner}
                onChange={(e) =>
                  setStoreForm({ ...storeForm, banner: e.target.value })
                }
                placeholder="Atau masukkan URL Banner langsung (opsional)"
                className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-xs font-medium outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />

              {/* Copywriting Kampanye Form */}
              <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Teks Kampanye Promosi (Opsional)
                </h4>
                <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label className="font-semibold text-slate-600 dark:text-slate-400">
                      Kicker Kampanye
                    </label>
                    <input
                      type="text"
                      value={storeForm.campaignKicker}
                      onChange={(e) =>
                        setStoreForm({
                          ...storeForm,
                          campaignKicker: e.target.value,
                        })
                      }
                      placeholder="misal: Penawaran Eksklusif Cabang"
                      className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 font-medium outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-semibold text-slate-600 dark:text-slate-400">
                      Judul Kampanye
                    </label>
                    <input
                      type="text"
                      value={storeForm.campaignTitle}
                      onChange={(e) =>
                        setStoreForm({
                          ...storeForm,
                          campaignTitle: e.target.value,
                        })
                      }
                      placeholder="misal: Koleksi Pilihan Resmi Cabang"
                      className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 font-medium outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-semibold text-slate-600 dark:text-slate-400">
                      Subtitle / Highlight
                    </label>
                    <input
                      type="text"
                      value={storeForm.campaignSubtitle}
                      onChange={(e) =>
                        setStoreForm({
                          ...storeForm,
                          campaignSubtitle: e.target.value,
                        })
                      }
                      placeholder="misal: Paket Bonus 3-in-1 Rp 0"
                      className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 font-medium outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-3">
                    <label className="font-semibold text-slate-600 dark:text-slate-400">
                      Deskripsi Kampanye
                    </label>
                    <textarea
                      rows={2}
                      value={storeForm.campaignDescription}
                      onChange={(e) =>
                        setStoreForm({
                          ...storeForm,
                          campaignDescription: e.target.value,
                        })
                      }
                      placeholder="misal: Dapatkan keuntungan langsung belanja di toko resmi: Paket bonus Rp 0, asuransi penuh kurir JNE/Gojek, dan garansi ganti unit 30 hari."
                      className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 font-medium leading-relaxed outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Banner Layanan & Garansi (Editorial 2 - Bagian Bawah) */}
            <div className="shadow-2xs space-y-5 rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 sm:p-7">
              <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-orange-600 dark:bg-orange-950/50">
                    <ShieldCheck className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                      3. Banner Layanan & Garansi (Editorial 2 - Bagian Servis
                      LCD & Klaim)
                    </h3>
                    <p className="text-xs text-slate-400">
                      Banner showcase layanan purna jual dan servis kilat LCD 2
                      jam di gerai Anda.
                    </p>
                  </div>
                </div>
                <label
                  htmlFor="store-secondary-banner-upload"
                  className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 active:scale-95 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                >
                  {uploadingSecondaryBanner ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {storeForm.secondaryBanner
                      ? 'Ganti Banner'
                      : 'Upload Banner Baru'}
                  </span>
                  <input
                    id="store-secondary-banner-upload"
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingSecondaryBanner}
                    onChange={(e) =>
                      handleGenericBannerUpload(
                        e,
                        'secondaryBanner',
                        'Banner Layanan & Garansi',
                        setUploadingSecondaryBanner
                      )
                    }
                  />
                </label>
              </div>

              {/* Secondary Banner Preview or Empty State */}
              {storeForm.secondaryBanner ? (
                <div className="relative aspect-[21/9] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
                  <img
                    src={storeForm.secondaryBanner}
                    alt="Banner Layanan"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 flex items-end justify-between bg-gradient-to-t from-black/60 via-transparent to-transparent p-4">
                    <span className="text-xs font-semibold text-white/90">
                      Banner Aktif Layanan & Servis
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setStoreForm((prev) => ({
                          ...prev,
                          secondaryBanner: '',
                        }))
                      }
                      className="backdrop-blur-xs inline-flex items-center gap-1 rounded-lg bg-slate-900/80 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-slate-900"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 py-8 text-center dark:border-slate-800 dark:bg-slate-950/40">
                  <ShieldCheck className="mb-2 h-7 w-7 text-slate-300" />
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Belum ada banner layanan khusus yang diunggah
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Halaman toko akan menampilkan artwork resmi Samsung Vision
                    AI / Servis Kilat LCD secara otomatis.
                  </p>
                </div>
              )}

              <input
                type="url"
                value={storeForm.secondaryBanner}
                onChange={(e) =>
                  setStoreForm({
                    ...storeForm,
                    secondaryBanner: e.target.value,
                  })
                }
                placeholder="Atau masukkan URL Banner Layanan (opsional)"
                className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-xs font-medium outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />

              {/* Copywriting Layanan Form */}
              <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Teks Layanan & Garansi (Opsional)
                </h4>
                <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="font-semibold text-slate-600 dark:text-slate-400">
                      Judul Layanan Cabang
                    </label>
                    <input
                      type="text"
                      value={storeForm.secondaryBannerTitle}
                      onChange={(e) =>
                        setStoreForm({
                          ...storeForm,
                          secondaryBannerTitle: e.target.value,
                        })
                      }
                      placeholder="misal: Servis Kilat LCD 2 Jam • Hub Jakarta Pusat"
                      className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 font-medium outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="font-semibold text-slate-600 dark:text-slate-400">
                      Deskripsi Layanan & Garansi Cabang
                    </label>
                    <textarea
                      rows={2}
                      value={storeForm.secondaryBannerDesc}
                      onChange={(e) =>
                        setStoreForm({
                          ...storeForm,
                          secondaryBannerDesc: e.target.value,
                        })
                      }
                      placeholder="misal: Layanan reparasi layar kilat bergaransi 30 hari di gerai resmi kami. Dikerjakan teknisi berpengalaman dengan suku cadang teruji."
                      className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 font-medium leading-relaxed outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 4. Slogan & Deskripsi Profil Toko (Informasi Gerai) */}
            <div className="shadow-2xs space-y-5 rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 sm:p-7">
              <div className="flex items-center gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-900/50">
                  <Building2 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                    4. Slogan & Deskripsi Profil Toko (Informasi Gerai)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Slogan dan deskripsi gerai yang tampil pada bento grid
                    kredibilitas toko di bagian bawah.
                  </p>
                </div>
              </div>

              <div className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 dark:text-slate-300">
                    Slogan / Tagline Toko
                  </label>
                  <input
                    type="text"
                    value={storeForm.tagline}
                    onChange={(e) =>
                      setStoreForm({ ...storeForm, tagline: e.target.value })
                    }
                    placeholder="misal: Pusat Gadget Resmi & Servis Layar Kilat Roxy Mas"
                    className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 font-medium outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 dark:text-slate-300">
                    Deskripsi Profil Toko
                  </label>
                  <textarea
                    rows={3}
                    value={storeForm.description}
                    onChange={(e) =>
                      setStoreForm({
                        ...storeForm,
                        description: e.target.value,
                      })
                    }
                    placeholder="misal: Melayani penjualan gadget original resmi bergaransi 30 hari tukar unit baru dan servis layar kilat langsung di tempat oleh teknisi berpengalaman."
                    className="w-full rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 font-medium leading-relaxed outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 2: PROFIL AKUN PENGELOLA & PASSWORD (Semua Admin / Admin Platform)   */}
        {/* ========================================================================= */}
        {(activeTab === 'ADMIN' || !isStoreAdmin) && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left Bento Card (7 cols): Data Akun Pengelola */}
            <div className="shadow-2xs space-y-6 rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 sm:p-7 lg:col-span-7">
              {/* Profile Avatar Header */}
              <div className="flex flex-col items-start gap-5 border-b border-slate-100 pb-6 dark:border-slate-800 sm:flex-row sm:items-center">
                <div className="group relative">
                  {userForm.image ? (
                    <img
                      src={userForm.image}
                      alt="Profile"
                      className="shadow-2xs h-20 w-20 rounded-3xl border-2 border-slate-200 object-cover dark:border-slate-700"
                    />
                  ) : (
                    <div className="shadow-2xs flex h-20 w-20 items-center justify-center rounded-3xl border-2 border-orange-200/60 bg-orange-100/80 text-2xl font-bold text-orange-700 dark:bg-orange-950/60 dark:text-orange-300">
                      {(userForm.name || 'A').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <label
                    htmlFor="image-upload"
                    title="Unggah Foto Profil Pengelola"
                    className="absolute -bottom-1.5 -right-1.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-orange-500 text-white shadow-md transition-all hover:bg-orange-600 active:scale-95 dark:border-slate-900"
                  >
                    {uploadingUserImage ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                    <input
                      id="image-upload"
                      type="file"
                      accept="image/*"
                      disabled={uploadingUserImage}
                      className="hidden"
                      onChange={handleImageUpload}
                    />
                  </label>
                </div>

                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {userForm.name || 'Pengelola Platform'}
                    </h3>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                        isSuperAdmin
                          ? 'border-slate-200 bg-slate-100 text-slate-800 dark:bg-slate-900/40 dark:text-slate-300'
                          : isAdminPlatform
                            ? 'border-slate-200 bg-slate-100 text-slate-800 dark:bg-slate-900/40 dark:text-slate-300'
                            : 'border-orange-200 bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400'
                      }`}
                    >
                      {isSuperAdmin
                        ? 'Super Admin'
                        : isAdminPlatform
                          ? 'Admin Platform'
                          : 'Admin Toko'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    {isAdminPlatform
                      ? 'Pengelola katalog gadget, verifikasi toko, dan klaim garansi'
                      : isSuperAdmin
                        ? 'Pengawas konsolidasi omzet Multi-PT & keamanan sistem'
                        : 'Penanggung jawab operasional cabang toko'}
                  </p>
                </div>
              </div>

              {/* Form Input Fields */}
              <div className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 dark:text-slate-300">
                    Nama Lengkap Pengelola *
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-3 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={userForm.name}
                      onChange={(e) =>
                        setUserForm({ ...userForm, name: e.target.value })
                      }
                      placeholder="Nama lengkap pengelola"
                      className="w-full rounded-2xl border border-slate-200/90 bg-white py-2.5 pl-9 pr-4 font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 dark:text-slate-300">
                    Email Akun (Login ID) *
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-3 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="email"
                      value={userForm.email}
                      onChange={(e) =>
                        setUserForm({ ...userForm, email: e.target.value })
                      }
                      placeholder="admin@affiliategadget.com"
                      className="w-full rounded-2xl border border-slate-200/90 bg-white py-2.5 pl-9 pr-4 font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 dark:text-slate-300">
                    Nomor WhatsApp / Kontak Pengelola
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-3 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="tel"
                      inputMode="tel"
                      value={userForm.phone}
                      onChange={(e) =>
                        setUserForm({
                          ...userForm,
                          phone: normalizeToLocalPhone(e.target.value),
                        })
                      }
                      placeholder="081288997701"
                      className="w-full rounded-2xl border border-slate-200/90 bg-white py-2.5 pl-9 pr-4 font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Info Hak Akses Admin Platform */}
              {!isStoreAdmin && (
                <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:bg-slate-800/40">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    <Layers className="h-3.5 w-3.5 text-orange-500" />
                    Cakupan Hak Akses Platform
                  </span>
                  <div className="grid grid-cols-1 gap-2 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-orange-600" />
                      <span>Katalog Gadget Publik</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-orange-600" />
                      <span>Verifikasi Cabang Toko</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-orange-600" />
                      <span>Pusat Klaim Garansi 30 Hari</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-orange-600" />
                      <span>Konfigurasi Akun Pengelola</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Bento Card (5 cols): Ganti Password & Keamanan */}
            <div className="shadow-2xs space-y-5 rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 sm:p-7 lg:col-span-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-orange-600 dark:bg-orange-950/50">
                    <KeyRound className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                      {resetOtpMode
                        ? 'Reset Kata Sandi via OTP'
                        : 'Keamanan & Sandi'}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {resetOtpMode
                        ? `Verifikasi untuk ${userForm.email || 'akun Anda'}`
                        : 'Perbarui kata sandi akun login Anda'}
                    </p>
                  </div>
                </div>

                {resetOtpMode && (
                  <button
                    type="button"
                    onClick={handleCancelResetOtpMode}
                    className="text-xs font-semibold text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    Batal
                  </button>
                )}
              </div>

              {resetError && (
                <div className="flex items-start gap-2 rounded-2xl border border-slate-200 bg-slate-100 p-3 text-xs font-medium text-slate-800 dark:border-slate-700/40 dark:bg-slate-900/30 dark:text-slate-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                  <span className="flex-1 leading-relaxed">{resetError}</span>
                </div>
              )}

              {!resetOtpMode ? (
                /* Mode Ganti Password Normal */
                <div className="space-y-3.5 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-slate-700 dark:text-slate-300">
                        Password Saat Ini
                      </label>
                      <button
                        type="button"
                        onClick={handleStartResetPassword}
                        disabled={isSendingResetOtp}
                        className="text-[11px] font-bold text-orange-600 hover:text-orange-700 hover:underline disabled:opacity-60 dark:text-orange-400"
                      >
                        {isSendingResetOtp
                          ? 'Mengirim OTP...'
                          : 'Lupa Password?'}
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-3 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="password"
                        value={userForm.currentPassword}
                        onChange={(e) =>
                          setUserForm({
                            ...userForm,
                            currentPassword: e.target.value,
                          })
                        }
                        placeholder="••••••••"
                        className="w-full rounded-2xl border border-slate-200/90 bg-white py-2.5 pl-9 pr-4 font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-slate-700 dark:text-slate-300">
                      Password Baru
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-3 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="password"
                        value={userForm.newPassword}
                        onChange={(e) =>
                          setUserForm({
                            ...userForm,
                            newPassword: e.target.value,
                          })
                        }
                        placeholder="Minimal 6 karakter"
                        className="w-full rounded-2xl border border-slate-200/90 bg-white py-2.5 pl-9 pr-4 font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-slate-700 dark:text-slate-300">
                      Konfirmasi Password Baru
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-3 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="password"
                        value={userForm.confirmPassword}
                        onChange={(e) =>
                          setUserForm({
                            ...userForm,
                            confirmPassword: e.target.value,
                          })
                        }
                        placeholder="Ulangi password baru"
                        className="w-full rounded-2xl border border-slate-200/90 bg-white py-2.5 pl-9 pr-4 font-medium outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                  </div>

                  {/* Lupa Password Lama Box - Teks keterangan dihapus sesuai instruksi user */}
                  <div className="rounded-2xl border border-orange-200/80 bg-orange-50/50 p-3.5 dark:border-orange-950/40 dark:bg-orange-950/20">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <KeyRound className="h-4 w-4 text-orange-600 dark:text-orange-400" />
                        <span className="font-bold text-slate-800 dark:text-slate-200">
                          Lupa Password Lama?
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleStartResetPassword}
                          disabled={isSendingResetOtp}
                          className="rounded-xl bg-orange-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-orange-600 active:scale-95 disabled:opacity-60"
                        >
                          {isSendingResetOtp ? (
                            <span className="flex items-center gap-1.5">
                              <RefreshCw className="h-3 w-3 animate-spin" />
                              Mengirim OTP...
                            </span>
                          ) : (
                            'Reset Password'
                          )}
                        </button>
                        <Link
                          href={`/forgot-password?email=${encodeURIComponent(userForm.email || '')}`}
                          className="sr-only"
                          tabIndex={-1}
                          aria-hidden="true"
                        >
                          Reset Password
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* Mode Reset Password via OTP */
                <div className="space-y-4 text-xs">
                  {/* Step 1: Input OTP */}
                  <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-slate-700 dark:text-slate-300">
                        Kode OTP (6 Digit)
                      </label>
                      <span className="font-mono text-[11px] font-bold text-orange-600 dark:text-orange-400">
                        {formatTimer(resetCountdown)}
                      </span>
                    </div>

                    {/* Dev OTP preview helper */}
                    {resetOtpPreview &&
                      process.env.NODE_ENV !== 'production' && (
                        <div className="flex items-center justify-between rounded-xl bg-slate-100 px-3 py-1.5 text-[11px] text-slate-800 dark:bg-slate-900/50 dark:text-slate-300">
                          <span>
                            Kode OTP (Dev):{' '}
                            <strong className="font-mono font-bold tracking-wider">
                              {resetOtpPreview}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setResetOtp(resetOtpPreview)
                              handleVerifyResetOtp(resetOtpPreview)
                            }}
                            className="rounded-lg bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-slate-800"
                          >
                            Gunakan
                          </button>
                        </div>
                      )}

                    <div className="relative">
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={6}
                        disabled={isResetOtpVerified}
                        value={resetOtp}
                        onChange={(e) => {
                          const val = e.target.value
                            .replace(/\D/g, '')
                            .slice(0, 6)
                          setResetOtp(val)
                          if (val.length === 6) {
                            handleVerifyResetOtp(val)
                          }
                        }}
                        placeholder="••••••"
                        className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-center font-mono text-lg font-bold tracking-[0.3em] outline-none transition dark:bg-slate-900 ${
                          isResetOtpVerified
                            ? 'border-orange-500 bg-orange-50/30 text-orange-700 dark:border-orange-500/50 dark:text-orange-300'
                            : 'border-slate-200/80 focus:border-orange-500 dark:border-slate-700 dark:text-white'
                        }`}
                      />
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      {isResetOtpVerified ? (
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-orange-600 dark:text-orange-400">
                          <CheckCircle2 className="h-4 w-4" />
                          <span>Kode OTP Terverifikasi</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleVerifyResetOtp()}
                          disabled={
                            isVerifyingResetOtp || resetOtp.length !== 6
                          }
                          className="rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-950"
                        >
                          {isVerifyingResetOtp
                            ? 'Memverifikasi...'
                            : 'Verifikasi OTP'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleResendResetOtp}
                        disabled={resetCooldown > 0 || isSendingResetOtp}
                        className="flex items-center gap-1 text-[11px] font-bold text-slate-700 hover:text-slate-800 disabled:cursor-not-allowed disabled:text-slate-400 dark:text-slate-400"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${isSendingResetOtp ? 'animate-spin' : ''}`}
                        />
                        {resetCooldown > 0
                          ? `Kirim Ulang (${resetCooldown}s)`
                          : 'Kirim Ulang'}
                      </button>
                    </div>
                  </div>

                  {/* Step 2: Input Password Baru di bawahnya jika OTP benar */}
                  {isResetOtpVerified && (
                    <div className="space-y-3.5 duration-200 animate-in fade-in slide-in-from-top-2">
                      <div className="space-y-1.5">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Password Baru
                        </label>
                        <div className="relative">
                          <Lock className="absolute left-3.5 top-3 h-3.5 w-3.5 text-slate-400" />
                          <input
                            type={showResetNewPassword ? 'text' : 'password'}
                            value={resetNewPassword}
                            onChange={(e) =>
                              setResetNewPassword(e.target.value)
                            }
                            placeholder="Minimal 6 karakter"
                            className="w-full rounded-xl border border-slate-200/80 bg-white py-2.5 pl-9 pr-9 font-medium outline-none transition focus:border-orange-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setShowResetNewPassword(!showResetNewPassword)
                            }
                            className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                          >
                            {showResetNewPassword ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Konfirmasi Password Baru
                        </label>
                        <div className="relative">
                          <Lock className="absolute left-3.5 top-3 h-3.5 w-3.5 text-slate-400" />
                          <input
                            type={
                              showResetConfirmPassword ? 'text' : 'password'
                            }
                            value={resetConfirmPassword}
                            onChange={(e) =>
                              setResetConfirmPassword(e.target.value)
                            }
                            placeholder="Ulangi password baru"
                            className="w-full rounded-xl border border-slate-200/80 bg-white py-2.5 pl-9 pr-9 font-medium outline-none transition focus:border-orange-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setShowResetConfirmPassword(
                                !showResetConfirmPassword
                              )
                            }
                            className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                          >
                            {showResetConfirmPassword ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleSaveNewPasswordWithOtp}
                        disabled={
                          isSavingNewPassword ||
                          resetNewPassword.length < 6 ||
                          resetNewPassword !== resetConfirmPassword
                        }
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 py-3 text-xs font-bold text-white transition hover:bg-orange-600 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50"
                      >
                        {isSavingNewPassword ? (
                          <span className="flex items-center gap-1.5">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Menyimpan Password...
                          </span>
                        ) : (
                          <>
                            <span>Simpan Password Baru</span>
                            <CheckCircle2 className="h-4 w-4" />
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </form>

      {/* Modal Verifikasi OTP Nomor Telepon untuk Perubahan Email / Nomor Telepon */}
      {isProfileOtpModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="backdrop-blur-xs fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/70 p-4 duration-200 animate-in fade-in">
            <div className="relative w-full max-w-sm rounded-3xl border border-slate-200/80 bg-white p-6 shadow-2xl duration-200 animate-in zoom-in-95 dark:border-slate-800 dark:bg-slate-900">
              {/* Close Button */}
              <button
                type="button"
                onClick={() => {
                  setIsProfileOtpModalOpen(false)
                  setProfileOtpError(null)
                  setProfileOtpCode('')
                }}
                className="absolute right-4 top-4 rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>

              {/* Header */}
              <div className="flex flex-col items-center text-center">
                <div className="shadow-xs mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-orange-100 bg-orange-50 text-orange-600 dark:border-orange-900/40 dark:bg-orange-950/40 dark:text-orange-400">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <h3 className="text-base font-bold text-slate-950 dark:text-white">
                  {profileOtpPurpose === 'CHANGE_EMAIL'
                    ? 'Verifikasi Ubah Email Akun'
                    : 'Verifikasi Ganti Nomor Telepon'}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Demi keamanan akun pengelola, masukkan 6 digit kode OTP yang
                  dikirimkan ke nomor WhatsApp / telepon:{' '}
                  <span className="font-bold text-slate-900 dark:text-white">
                    {profileOtpMaskedPhone || profileOtpTargetPhone}
                  </span>
                </p>
              </div>

              {/* Dev Preview if available */}
              {profileOtpPreview && (
                <div className="mt-3 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-center text-xs font-semibold text-orange-700 dark:border-orange-800/40 dark:bg-orange-950/30 dark:text-orange-300">
                  🔑 Kode OTP (Dev):{' '}
                  <strong className="font-mono text-sm tracking-widest text-orange-600">
                    {profileOtpPreview}
                  </strong>
                </div>
              )}

              {/* Error Message */}
              {profileOtpError && (
                <div className="mt-3 flex items-start gap-2 rounded-2xl border border-slate-200 bg-slate-100 p-3 text-xs font-medium text-slate-800 dark:border-slate-700/40 dark:bg-slate-900/30 dark:text-slate-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                  <span className="flex-1 leading-relaxed">
                    {profileOtpError}
                  </span>
                </div>
              )}

              {/* OTP Input */}
              <div className="mt-5 space-y-2">
                <label className="block text-center text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  KODE VERIFIKASI 6 DIGIT
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={profileOtpCode}
                  onChange={(e) => {
                    setProfileOtpError(null)
                    setProfileOtpCode(e.target.value.replace(/\D/g, ''))
                  }}
                  placeholder="123456"
                  autoFocus
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-3 text-center font-mono text-2xl font-black tracking-[0.35em] text-slate-950 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {/* Expiry & Resend */}
              <div className="mt-4 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  Berlaku:{' '}
                  <strong className="font-mono text-slate-800 dark:text-slate-200">
                    {formatTimer(profileOtpExpiresIn)}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => handleRequestProfileOtp(profileOtpPurpose)}
                  disabled={isRequestingProfileOtp || profileOtpExpiresIn > 240}
                  className="font-bold text-orange-600 hover:underline disabled:opacity-40 disabled:hover:no-underline dark:text-orange-400"
                >
                  {isRequestingProfileOtp ? 'Mengirim...' : 'Kirim Ulang'}
                </button>
              </div>

              {/* Action Buttons */}
              <div className="mt-6 flex gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileOtpModalOpen(false)
                    setProfileOtpError(null)
                    setProfileOtpCode('')
                  }}
                  className="w-1/2 rounded-full border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleVerifyAndSubmitProfileOtp}
                  disabled={isVerifyingProfileOtp || profileOtpCode.length < 6}
                  className="shadow-xs flex w-1/2 items-center justify-center gap-1.5 rounded-full bg-orange-500 py-2.5 text-xs font-bold text-white transition hover:bg-orange-600 active:scale-95 disabled:opacity-50"
                >
                  {isVerifyingProfileOtp ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  <span>Verifikasi & Simpan</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
