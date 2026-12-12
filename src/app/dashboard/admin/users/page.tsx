'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { usePageGuard } from '@/hooks/use-page-guard'
import {
  Users,
  Search,
  Plus,
  Download,
  Trash2,
  Edit,
  ShieldCheck,
  Store,
  Mail,
  Phone,
  Calendar,
  X,
  ShoppingBag,
  Shield,
  UserCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react'
import CreateUserModal from '@/components/admin/create-user-modal'
import EditUserModal from '@/components/admin/edit-user-modal'
import { toast } from 'sonner'

interface User {
  id: string
  name: string | null
  email: string
  image: string | null
  role: string
  phone: string | null
  isActive: boolean
  mitraStatus: string | null
  createdAt: string
  updatedAt: string
  technician?: { id: string } | null
}

interface Stats {
  byRole: Record<string, number>
  pendingMitra: number
  technicians: number
}

export default function UsersPage() {
  const { isLoading: guardLoading, isAllowed } = usePageGuard(
    '/dashboard/admin/users'
  )
  const router = useRouter()
  const [users, setUsers] = useState<User[]>([])
  const [stats, setStats] = useState<Stats>({
    byRole: {},
    pendingMitra: 0,
    technicians: 0,
  })
  const [loading, setLoading] = useState(true)
  const [mounted, setMounted] = useState(false)

  // Filters
  const [roleFilter, setRoleFilter] = useState('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [editingUser, setEditingUser] = useState<User | null>(null)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Fetch users
  const fetchUsers = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        limit: '20',
        role: roleFilter,
        search: searchQuery,
      })

      const res = await fetch(`/api/admin/users?${params}`)

      if (!res.ok) {
        if (res.status === 401) {
          toast.error('Sesi habis. Silakan login kembali.')
          router.push('/login')
          return
        }
        throw new Error('Gagal memuat pengguna')
      }

      const text = await res.text()
      if (!text) throw new Error('Respon server kosong')

      const data = JSON.parse(text)
      setUsers(data.users || [])
      setStats(data.stats || { byRole: {}, pendingMitra: 0, technicians: 0 })
      setTotalPages(data.pagination?.totalPages || 1)
    } catch (error) {
      console.error('Error fetching users:', error)
      toast.error('Gagal memuat data pengguna')
    } finally {
      setLoading(false)
    }
  }, [page, roleFilter, searchQuery, router])

  useEffect(() => {
    fetchUsers()
  }, [fetchUsers])

  // Delete user state
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<User | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  // Export CSV
  const handleExport = () => {
    const params = new URLSearchParams({
      role: roleFilter,
    })
    window.open(`/api/admin/users/export?${params}`, '_blank')
  }

  // Delete user confirmation
  const handleConfirmDelete = async () => {
    if (!deleteConfirmUser) return
    setIsDeleting(true)

    try {
      const res = await fetch(`/api/admin/users/${deleteConfirmUser.id}`, {
        method: 'DELETE',
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menghapus pengguna')
      }

      toast.success(
        data.message ||
          `Akun "${deleteConfirmUser.name || deleteConfirmUser.email}" berhasil dihapus`
      )
      setDeleteConfirmUser(null)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('admin-notifications-refresh'))
      }
      fetchUsers()
    } catch (error) {
      console.error('Error deleting user:', error)
      toast.error(
        error instanceof Error ? error.message : 'Gagal menghapus pengguna'
      )
    } finally {
      setIsDeleting(false)
    }
  }

  // Helper to determine if a user account is effectively active
  const isUserActive = (user: User) => {
    if (user.role === 'MITRA' || user.role === 'STORE_ADMIN') {
      return Boolean(user.isActive && user.mitraStatus === 'APPROVED')
    }
    return Boolean(user.isActive)
  }

  // Quick toggle active/suspend status
  const handleToggleStatus = async (user: User) => {
    if (user.role === 'SUPER_ADMIN') {
      toast.error('Akun Super Admin tidak dapat dinonaktifkan')
      return
    }

    const currentlyActive = isUserActive(user)
    const newStatus = !currentlyActive

    const payload: { isActive: boolean; mitraStatus?: string; role?: string } =
      {
        isActive: newStatus,
        role: user.role,
      }

    // Jika mengaktifkan akun mitra / admin toko, otomatis setujui status kemitraannya
    if (user.role === 'MITRA' && newStatus) {
      payload.mitraStatus = 'APPROVED'
    }
    if (user.role === 'STORE_ADMIN' && newStatus) {
      payload.mitraStatus = 'APPROVED'
    }

    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const error = await res.json()
        throw new Error(error.error || 'Gagal mengubah status akun')
      }

      toast.success(
        `Akun ${user.name || user.email} berhasil ${newStatus ? 'diaktifkan' : 'dinonaktifkan'}`
      )
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('admin-notifications-refresh'))
      }
      fetchUsers()
    } catch (error) {
      console.error('Error toggling status:', error)
      toast.error(
        error instanceof Error ? error.message : 'Gagal mengubah status akun'
      )
    }
  }

  const getRoleBadge = (user: User) => {
    if (user.technician) {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-orange-200/60 bg-orange-50 px-2.5 py-0.5 text-[10px] font-semibold text-orange-700 dark:border-orange-800/40 dark:bg-orange-950/40 dark:text-orange-300">
          Teknisi
        </span>
      )
    }
    if (user.role === 'SUPER_ADMIN') {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-slate-200/60 bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-800 dark:border-slate-700/40 dark:bg-slate-900/40 dark:text-slate-300">
          Super Admin
        </span>
      )
    }
    if (user.role === 'ADMIN') {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-slate-200/60 bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-800 dark:border-slate-700/40 dark:bg-slate-900/40 dark:text-slate-300">
          Admin Platform
        </span>
      )
    }
    if (user.role === 'AFTER_SALES') {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-orange-200/60 bg-orange-50 px-2.5 py-0.5 text-[10px] font-semibold text-orange-700 dark:border-orange-800/40 dark:bg-orange-950/40 dark:text-orange-300">
          After Sales
        </span>
      )
    }
    if (user.role === 'STORE_ADMIN') {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-slate-200/60 bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-800 dark:border-slate-700/40 dark:bg-slate-900/40 dark:text-slate-300">
          Admin Toko
        </span>
      )
    }
    if (user.role === 'MITRA') {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-orange-200/60 bg-orange-50 px-2.5 py-0.5 text-[10px] font-semibold text-orange-700 dark:border-orange-800/40 dark:bg-orange-950/40 dark:text-orange-300">
          Mitra Servis
        </span>
      )
    }
    return (
      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-slate-200/60 bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:border-slate-700/60 dark:bg-slate-800 dark:text-slate-300">
        Customer
      </span>
    )
  }

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr)
      return d.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    } catch {
      return dateStr
    }
  }

  const totalUsers = Object.values(stats.byRole).reduce((a, b) => a + b, 0)
  const totalSuperAndAdmin =
    (stats.byRole.ADMIN || 0) + (stats.byRole.SUPER_ADMIN || 0)

  return (
    <div
      className="mx-auto max-w-6xl space-y-6 pb-12 pt-1"
      suppressHydrationWarning
    >
      {/* ========================================================================= */}
      {/* 1. TOP KPI METRIC CARDS (Bento Metric Grid)                               */}
      {/* ========================================================================= */}
      <div className="no-scrollbar flex items-stretch gap-3 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:pb-0 lg:grid-cols-4">
        {/* 1. Total Pengguna (Action Orange Highlight) */}
        <div className="shadow-2xs hover:shadow-xs group flex min-w-[200px] flex-1 flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 transition-all duration-200 hover:border-orange-200 dark:border-slate-800 dark:bg-slate-900 sm:min-w-0 sm:p-4">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 sm:text-[11px]">
              Total Pengguna
            </span>
            <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-orange-50 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400">
              <Users className="h-3 w-3" />
            </div>
          </div>
          <div className="mt-2">
            <p className="text-base font-bold tabular-nums tracking-tight text-slate-900 dark:text-white sm:text-lg">
              {totalUsers} Pengguna
            </p>
            <div className="mt-1 flex items-center gap-1.5 text-[10px] sm:text-[11px]">
              <span className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400">
                <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
                Semua Akun
              </span>
              <span className="text-slate-400 dark:text-slate-500">
                · Terdaftar
              </span>
            </div>
          </div>
        </div>

        {/* 2. Customer Pembeli */}
        <div className="shadow-2xs hover:shadow-xs group flex min-w-[200px] flex-1 flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 transition-all duration-200 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 sm:min-w-0 sm:p-4">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 sm:text-[11px]">
              Customer Pembeli
            </span>
            <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
              <ShoppingBag className="h-3 w-3" />
            </div>
          </div>
          <div className="mt-2">
            <p className="text-base font-bold tabular-nums tracking-tight text-slate-900 dark:text-white sm:text-lg">
              {stats.byRole.CUSTOMER || 0} Member
            </p>
            <div className="mt-1 flex items-center gap-1.5 text-[10px] sm:text-[11px]">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-400">
                <span className="h-1.5 w-1.5 rounded-full bg-slate-700" />
                Member Aktif
              </span>
              <span className="text-slate-400 dark:text-slate-500">
                · Belanja
              </span>
            </div>
          </div>
        </div>

        {/* 3. Admin Toko */}
        <div className="shadow-2xs hover:shadow-xs group flex min-w-[200px] flex-1 flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 transition-all duration-200 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 sm:min-w-0 sm:p-4">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 sm:text-[11px]">
              Admin Toko
            </span>
            <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
              <Store className="h-3 w-3" />
            </div>
          </div>
          <div className="mt-2">
            <p className="text-base font-bold tabular-nums tracking-tight text-slate-900 dark:text-white sm:text-lg">
              {stats.byRole.STORE_ADMIN || 0} Akun
            </p>
            <div className="mt-1 flex items-center gap-1.5 text-[10px] sm:text-[11px]">
              <span className="font-semibold text-slate-700 dark:text-slate-400">
                Pengelola Toko
              </span>
              <span className="text-slate-400 dark:text-slate-500">
                · Cabang PT
              </span>
            </div>
          </div>
        </div>

        {/* 4. Superadmin */}
        <div className="shadow-2xs hover:shadow-xs group flex min-w-[200px] flex-1 flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 transition-all duration-200 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 sm:min-w-0 sm:p-4">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 sm:text-[11px]">
              Superadmin
            </span>
            <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
              <ShieldCheck className="h-3 w-3" />
            </div>
          </div>
          <div className="mt-2">
            <p className="text-base font-bold tabular-nums tracking-tight text-slate-900 dark:text-white sm:text-lg">
              {totalSuperAndAdmin} Akun
            </p>
            <div className="mt-1 flex items-center gap-1.5 text-[10px] sm:text-[11px]">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Pengelola Sistem
              </span>
              <span className="text-slate-400 dark:text-slate-500">
                · Akses Penuh
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. UNIFIED TOOLBAR (Role Tabs, Live Search, Export & Tambah Akun)         */}
      {/* ========================================================================= */}
      <div className="shadow-2xs flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900 sm:p-3 md:flex-row md:items-center">
        {/* Role Tabs Switcher */}
        <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100/80 p-1 dark:bg-slate-800/80">
          {[
            { id: 'ALL', label: 'Semua Role' },
            { id: 'SUPER_ADMIN', label: 'Superadmin' },
            { id: 'AFTER_SALES', label: 'After Sales' },
            { id: 'STORE_ADMIN', label: 'Admin Toko' },
            { id: 'MITRA', label: 'Mitra Servis' },
            { id: 'CUSTOMER', label: 'Customer' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setRoleFilter(tab.id)
                setPage(1)
              }}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                roleFilter === tab.id
                  ? 'shadow-2xs bg-white text-slate-950 dark:bg-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search Box, Export & Primary CTA */}
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-nowrap md:flex-initial">
          {/* Live Search with orange focus ring */}
          <div className="relative w-full sm:w-56 md:w-64">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Cari nama atau email..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value)
                setPage(1)
              }}
              className="dark:focus:bg-slate-850 w-full rounded-xl border border-slate-200/80 bg-slate-50 py-2 pl-8 pr-7 text-xs font-medium text-slate-900 placeholder-slate-400 outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-orange-400"
            />
            {searchQuery && (
              <button
                onClick={() => {
                  setSearchQuery('')
                  setPage(1)
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Export Button */}
          <button
            onClick={handleExport}
            className="dark:hover:bg-slate-750 inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            title="Export CSV data pengguna"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export</span>
          </button>

          {/* Primary Action Button (+ Tambah Akun with Action Orange) */}
          <button
            onClick={() => setShowCreateModal(true)}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-orange-500 px-3.5 py-2 text-xs font-bold text-white shadow-sm shadow-orange-500/25 transition hover:bg-orange-600 active:scale-95"
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
            <span>Tambah Akun</span>
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 3. USER DATA TABLE LIST (Modern, Scannable & High-Density)                */}
      {/* ========================================================================= */}
      <div className="shadow-2xs overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
        {!mounted || loading ? (
          <div className="space-y-4 p-8">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="flex animate-pulse items-center justify-between gap-4 border-b border-slate-100 py-3 last:border-0 dark:border-slate-800"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-slate-200 dark:bg-slate-800" />
                  <div className="space-y-1.5">
                    <div className="h-4 w-36 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3 w-48 rounded bg-slate-100 dark:bg-slate-800/60" />
                  </div>
                </div>
                <div className="hidden h-6 w-24 rounded-full bg-slate-100 dark:bg-slate-800 sm:block" />
                <div className="hidden h-4 w-28 rounded bg-slate-100 dark:bg-slate-800 md:block" />
                <div className="h-6 w-20 rounded-full bg-slate-100 dark:bg-slate-800" />
                <div className="h-7 w-20 rounded-full bg-slate-200 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        ) : users.length === 0 ? (
          <div className="space-y-3 p-16 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-orange-500 dark:bg-orange-950/40">
              <Users className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Tidak ada pengguna ditemukan
              </p>
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                {searchQuery || roleFilter !== 'ALL'
                  ? 'Coba ubah kata kunci pencarian atau filter role.'
                  : 'Belum ada akun pengguna yang terdaftar.'}
              </p>
            </div>
            {(searchQuery || roleFilter !== 'ALL') && (
              <button
                onClick={() => {
                  setSearchQuery('')
                  setRoleFilter('ALL')
                  setPage(1)
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50/50 px-3.5 py-1.5 text-xs font-semibold text-orange-700 transition hover:bg-orange-100/60 dark:border-orange-800/60 dark:bg-orange-950/30 dark:text-orange-300"
              >
                Reset Filter
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/75 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-500">
                  <th className="px-4 py-3.5 sm:px-5">Pengguna & Profil</th>
                  <th className="px-4 py-3.5">Peran & Akses</th>
                  <th className="hidden px-4 py-3.5 sm:table-cell">
                    Kontak & Telepon
                  </th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="hidden px-4 py-3.5 md:table-cell">
                    Terdaftar
                  </th>
                  <th className="px-4 py-3.5 text-right sm:px-5">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {users.map((user) => {
                  const initial = (user.name || user.email || 'U')
                    .charAt(0)
                    .toUpperCase()
                  const isSuperAdmin = user.role === 'SUPER_ADMIN'

                  return (
                    <tr
                      key={user.id}
                      className="group transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
                    >
                      {/* 1. User Identity & Orange Squircle Avatar */}
                      <td className="px-4 py-3.5 sm:px-5">
                        <div className="flex items-center gap-3">
                          {user.image ? (
                            <img
                              src={user.image}
                              alt={user.name || 'User'}
                              className="shadow-2xs h-9 w-9 shrink-0 rounded-xl border border-slate-200/60 object-cover dark:border-slate-700/60"
                            />
                          ) : (
                            <div className="shadow-2xs flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-orange-200/60 bg-orange-100/80 text-xs font-bold text-orange-700 dark:border-orange-800/40 dark:bg-orange-950/60 dark:text-orange-300">
                              {initial}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-slate-950 transition-colors group-hover:text-orange-600 dark:text-white dark:group-hover:text-orange-400 sm:text-sm">
                              {user.name || 'Pengguna Tanpa Nama'}
                            </p>
                            <p className="mt-0.5 max-w-[200px] truncate font-sans text-[11px] text-slate-400 dark:text-slate-500 sm:max-w-xs">
                              {user.email}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* 2. Role Badge */}
                      <td className="whitespace-nowrap px-4 py-3.5">
                        {getRoleBadge(user)}
                      </td>

                      {/* 3. Phone / WA */}
                      <td className="hidden px-4 py-3.5 sm:table-cell">
                        {user.phone ? (
                          <div className="flex items-center gap-1.5 font-mono text-xs text-slate-700 dark:text-slate-300">
                            <Phone className="h-3 w-3 shrink-0 font-sans text-slate-400" />
                            <span>{user.phone}</span>
                          </div>
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600">
                            -
                          </span>
                        )}
                      </td>

                      {/* 4. Active Status */}
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                            isUserActive(user)
                              ? 'border-orange-200/60 bg-orange-50 text-orange-700 dark:border-orange-800/40 dark:bg-orange-950/40 dark:text-orange-400'
                              : 'border-slate-200/60 bg-slate-100 text-slate-800 dark:border-slate-700/40 dark:bg-slate-900/40 dark:text-slate-400'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isUserActive(user)
                                ? 'bg-orange-500'
                                : 'bg-slate-700'
                            }`}
                          />
                          {isUserActive(user) ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>

                      {/* 5. Registered Date */}
                      <td className="hidden px-4 py-3.5 md:table-cell">
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {formatDate(user.createdAt)}
                        </span>
                      </td>

                      {/* 6. Quick Action Buttons */}
                      <td className="px-4 py-3.5 text-right sm:px-5">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Toggle Active/Inactive Button */}
                          {!isSuperAdmin && (
                            <button
                              onClick={() => handleToggleStatus(user)}
                              className={`rounded-lg px-2.5 py-1 text-[10px] font-semibold transition ${
                                isUserActive(user)
                                  ? 'bg-slate-100 text-slate-800 hover:bg-slate-100 dark:bg-slate-900/40 dark:text-slate-400'
                                  : 'bg-orange-50 text-orange-700 hover:bg-orange-100 dark:bg-orange-950/40 dark:text-orange-400'
                              }`}
                              title={
                                isUserActive(user)
                                  ? 'Nonaktifkan akun pengguna ini'
                                  : 'Aktifkan akun pengguna ini'
                              }
                            >
                              {isUserActive(user) ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                          )}

                          {/* Edit Role Button */}
                          <button
                            onClick={() => {
                              setEditingUser(user)
                              setShowEditModal(true)
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-orange-300 hover:text-orange-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-orange-800 dark:hover:text-orange-400"
                            title="Ubah Role & Status"
                          >
                            <Edit className="h-3 w-3 text-slate-400 group-hover:text-orange-500" />
                            <span>Edit</span>
                          </button>

                          {/* Delete Button */}
                          {!isSuperAdmin && (
                            <button
                              onClick={() => setDeleteConfirmUser(user)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200/80 bg-white text-slate-400 transition hover:border-slate-200 hover:bg-slate-100 hover:text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-slate-700 dark:hover:bg-slate-900/40 dark:hover:text-slate-400"
                              title="Hapus Akun Pengguna"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 4. PAGINATION FOOTER                                                      */}
      {/* ========================================================================= */}
      {totalPages > 1 && !loading && (
        <div className="flex items-center justify-between pt-2">
          <p className="text-xs text-slate-400 dark:text-slate-500">
            Halaman {page} dari {totalPages}
          </p>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage(Math.max(1, page - 1))}
              disabled={page === 1}
              className="shadow-2xs rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Sebelumnya
            </button>
            <button
              onClick={() => setPage(Math.min(totalPages, page + 1))}
              disabled={page === totalPages}
              className="shadow-2xs rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Selanjutnya
            </button>
          </div>
        </div>
      )}

      {/* Modals */}
      {showCreateModal && (
        <CreateUserModal
          isOpen={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          onSuccess={() => {
            setShowCreateModal(false)
            fetchUsers()
          }}
        />
      )}

      {showEditModal && editingUser && (
        <EditUserModal
          isOpen={showEditModal}
          user={editingUser}
          onClose={() => {
            setShowEditModal(false)
            setEditingUser(null)
          }}
          onSuccess={() => {
            setShowEditModal(false)
            setEditingUser(null)
            fetchUsers()
          }}
        />
      )}

      {/* Modal Konfirmasi Hapus Akun (Simple & Modern) */}
      {deleteConfirmUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="backdrop-blur-xs fixed inset-0 bg-slate-950/60 transition-opacity"
            onClick={() => !isDeleting && setDeleteConfirmUser(null)}
          />
          <div className="relative w-full max-w-sm rounded-3xl border border-slate-200/90 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col items-center text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 dark:bg-slate-900/50 dark:text-slate-400">
                <Trash2 className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold text-slate-950 dark:text-white">
                Hapus Akun Pengguna?
              </h3>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Apakah Anda yakin ingin menghapus akun{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  "{deleteConfirmUser.name || deleteConfirmUser.email}"
                </strong>
                ?
              </p>

              {deleteConfirmUser.role === 'STORE_ADMIN' && (
                <div className="mt-3.5 w-full rounded-2xl border border-orange-200/80 bg-orange-50/60 p-3 text-left text-[11px] text-orange-700 dark:border-orange-800/40 dark:bg-orange-950/30 dark:text-orange-300">
                  ⚠️ <strong>Perhatian:</strong> Akun ini adalah Admin Toko.
                  Toko terkait akan dinonaktifkan sementara dan seluruh riwayat
                  transaksi tetap aman hingga Anda menunjuk admin penanggung
                  jawab baru di menu Toko.
                </div>
              )}

              <div className="mt-6 flex w-full gap-2.5">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteConfirmUser(null)}
                  className="flex-1 rounded-2xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="shadow-xs inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 active:scale-95 disabled:opacity-50"
                >
                  {isDeleting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  <span>Hapus Akun</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
