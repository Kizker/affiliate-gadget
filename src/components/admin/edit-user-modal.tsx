'use client'

import { useState, useEffect } from 'react'
import {
  X,
  Loader2,
  ShieldCheck,
  User,
  Mail,
  Phone,
  Shield,
  ChevronDown,
  CheckCircle2,
  AlertCircle,
  Check,
} from 'lucide-react'
import { toast } from 'sonner'
import { CustomSelect } from '@/components/ui/custom-select'

interface UserData {
  id: string
  name: string | null
  email: string
  role: string
  phone: string | null
  isActive: boolean
  mitraStatus: string | null
}

interface EditUserModalProps {
  isOpen: boolean
  user: UserData | null
  onClose: () => void
  onSuccess: () => void
}

export default function EditUserModal({
  isOpen,
  user,
  onClose,
  onSuccess,
}: EditUserModalProps) {
  const [loading, setLoading] = useState(false)
  const [formData, setFormData] = useState(() => ({
    role: user?.role || '',
    isActive: user?.isActive ?? true,
    mitraStatus: user?.mitraStatus || '',
  }))

  useEffect(() => {
    if (user) {
      setFormData({
        role: user.role,
        isActive: user.isActive,
        mitraStatus: user.mitraStatus || '',
      })
    }
  }, [user])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return

    setLoading(true)

    try {
      const updateData: {
        role: string
        isActive: boolean
        mitraStatus?: string
      } = {
        role: formData.role,
        isActive: formData.isActive,
      }

      if (
        (formData.role === 'MITRA' || formData.role === 'STORE_ADMIN') &&
        formData.mitraStatus
      ) {
        updateData.mitraStatus = formData.mitraStatus
      } else if (
        (formData.role === 'MITRA' || formData.role === 'STORE_ADMIN') &&
        formData.isActive
      ) {
        updateData.mitraStatus = 'APPROVED'
      }

      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updateData),
      })

      if (!res.ok) {
        const error = await res.json()
        throw new Error(error.error || 'Gagal memperbarui akun pengguna')
      }

      toast.success('Akun pengguna berhasil diperbarui!')
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('admin-notifications-refresh'))
      }
      onSuccess()
      onClose()
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui akun pengguna'
      )
    } finally {
      setLoading(false)
    }
  }

  if (!isOpen || !user) return null

  const isSuperAdmin = user.role === 'SUPER_ADMIN'

  const baseRoleOptions = [
    {
      value: 'CUSTOMER',
      label: 'Customer (Pembeli)',
      description: 'Akses belanja gadget, cek resi & klaim garansi 30 hari',
    },
    {
      value: 'STORE_ADMIN',
      label: 'Admin Toko (Cabang PT)',
      description: 'Kelola inventori unit fisik & pesanan cabang toko',
    },
    {
      value: 'MITRA',
      label: 'Mitra Servis (Bengkel & Promosi Servis)',
      description:
        'Kelola profil bengkel, layanan servis, galeri workshop & promosi di tab Servis',
    },
    {
      value: 'AFTER_SALES',
      label: 'Admin After Sales (Purna Jual)',
      description:
        'Kelola chat pesanan selesai, retur garansi & keluhan pelanggan grup toko',
    },
    {
      value: 'SUPER_ADMIN',
      label: 'Superadmin (Akses Penuh)',
      description: 'Hak akses tertinggi ke seluruh aktivitas platform & omzet',
    },
  ]

  const fallbackOption =
    user?.role && !baseRoleOptions.some((r) => r.value === user.role)
      ? [
          {
            value: user.role,
            label: user.role,
            description: 'Role akun terdaftar',
          },
        ]
      : []

  const roleOptions = [...baseRoleOptions, ...fallbackOption]

  const initial = (user.name || user.email || 'U').charAt(0).toUpperCase()

  return (
    <div className="backdrop-blur-xs fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 duration-150 animate-in fade-in">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xl duration-150 animate-in zoom-in-95 dark:border-slate-800 dark:bg-slate-900 sm:max-w-lg">
        {/* Header with Action Orange Accent */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-800/40 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-orange-500 text-white shadow-sm shadow-orange-500/25">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-950 dark:text-white sm:text-lg">
                Edit Hak Akses & Status
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pengaturan hak akses dan izin operasional akun
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-400 transition hover:text-slate-700 dark:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="space-y-5 p-5 text-xs sm:p-6">
          {/* User Profile Card */}
          <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/50">
            <div className="shadow-2xs flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-orange-200/60 bg-orange-100/80 text-sm font-bold text-orange-700 dark:border-orange-800/40 dark:bg-orange-950/60 dark:text-orange-300">
              {initial}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-slate-950 dark:text-white">
                {user.name || 'Pengguna Tanpa Nama'}
              </p>
              <div className="mt-0.5 flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <Mail className="h-3 w-3 shrink-0 text-slate-400" />
                <span className="truncate font-mono text-xs">{user.email}</span>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                formData.isActive
                  ? 'border-orange-200/60 bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400'
                  : 'border-slate-200/60 bg-slate-100 text-slate-800 dark:bg-slate-900/40 dark:text-slate-400'
              }`}
            >
              {formData.isActive ? '● Aktif' : '● Nonaktif'}
            </span>
          </div>

          {isSuperAdmin ? (
            <div className="rounded-2xl border border-orange-200/80 bg-orange-50/60 p-4 text-orange-700 dark:border-orange-800/60 dark:bg-orange-950/30 dark:text-orange-300">
              <div className="flex items-center gap-2 text-xs font-bold">
                <AlertCircle className="h-4 w-4 text-orange-600" />
                <span>Akun Super Admin Terproteksi</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-orange-700/90 dark:text-orange-400">
                Hak akses akun Super Admin dilindungi oleh sistem keamanan
                platform dan tidak dapat diubah maupun dinonaktifkan.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Role Selector */}
              <div>
                <label className="mb-1.5 block font-semibold text-slate-700 dark:text-slate-300">
                  Peran & Hak Akses (Role){' '}
                  <span className="text-orange-500">*</span>
                </label>
                <CustomSelect
                  value={formData.role}
                  onChange={(val) => setFormData({ ...formData, role: val })}
                  options={roleOptions.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                  placeholder="Pilih Hak Akses (Role)..."
                  icon={<Shield className="h-4 w-4 text-slate-400" />}
                />
                <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                  {roleOptions.find((r) => r.value === formData.role)
                    ?.description || 'Pilih hak akses akun pengguna'}
                </p>
              </div>

              {/* Status Verification for Store / Mitra */}
              {(formData.role === 'MITRA' ||
                formData.role === 'STORE_ADMIN') && (
                <div>
                  <label className="mb-1.5 block font-semibold text-slate-700 dark:text-slate-300">
                    Status Verifikasi Toko / Mitra
                  </label>
                  <CustomSelect
                    value={formData.mitraStatus || ''}
                    onChange={(val) =>
                      setFormData({ ...formData, mitraStatus: val })
                    }
                    placeholder="Pilih Status Verifikasi"
                    options={[
                      { value: 'PENDING', label: 'Pending (Menunggu Review)' },
                      {
                        value: 'APPROVED',
                        label: 'Approved (Terverifikasi & Aktif)',
                      },
                      { value: 'REJECTED', label: 'Rejected (Ditolak)' },
                    ]}
                  />
                </div>
              )}

              {/* Modern iOS/Linear Style Interactive Switch for Account Status */}
              <div className="pt-2">
                <div
                  onClick={() =>
                    setFormData({ ...formData, isActive: !formData.isActive })
                  }
                  className={`flex cursor-pointer select-none items-center justify-between rounded-2xl border p-4 transition ${
                    formData.isActive
                      ? 'border-orange-200/80 bg-orange-50/30 dark:border-orange-800/40 dark:bg-orange-950/20'
                      : 'dark:bg-slate-850 border-slate-200/80 bg-slate-50/70 dark:border-slate-800'
                  }`}
                >
                  <div className="pr-4">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {formData.isActive
                          ? 'Status Akun Aktif'
                          : 'Status Akun Dinonaktifkan'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {formData.isActive
                        ? 'Pengguna dapat masuk dan beraktivitas di platform secara normal.'
                        : 'Pengguna ditangguhkan dan tidak dapat masuk ke sistem.'}
                    </p>
                  </div>

                  {/* Sleek Toggle Switch */}
                  <div
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                      formData.isActive
                        ? 'bg-orange-500'
                        : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                        formData.isActive ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </div>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="dark:hover:bg-slate-750 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 px-5 py-2.5 text-xs font-bold text-white shadow-sm shadow-orange-500/25 transition hover:bg-orange-600 active:scale-95 disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>Simpan Perubahan</span>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
