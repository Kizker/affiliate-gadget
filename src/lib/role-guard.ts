import { UserRole } from '@prisma/client'

const PRIVILEGED_ROLES: string[] = ['SUPER_ADMIN', 'ADMIN']

/**
 * Validasi penetapan role oleh aktor yang sedang login.
 * - Role harus bernilai enum UserRole yang valid.
 * - Hanya SUPER_ADMIN yang boleh menetapkan SUPER_ADMIN / ADMIN.
 * - STORE_ADMIN hanya boleh menetapkan STORE_SALES atau CUSTOMER.
 */
export function canAssignRole(
  actorRole: string | undefined,
  targetRole: unknown
): { ok: true } | { ok: false; error: string } {
  if (
    typeof targetRole !== 'string' ||
    !(Object.values(UserRole) as string[]).includes(targetRole)
  ) {
    return { ok: false, error: 'Role tidak valid' }
  }
  if (actorRole === 'SUPER_ADMIN') return { ok: true }
  if (PRIVILEGED_ROLES.includes(targetRole)) {
    return {
      ok: false,
      error:
        'Hanya Superadmin yang dapat menetapkan role Admin atau Superadmin',
    }
  }
  if (actorRole === 'STORE_ADMIN') {
    if (targetRole === 'STORE_SALES' || targetRole === 'CUSTOMER')
      return { ok: true }
    return {
      ok: false,
      error: 'Admin Toko hanya dapat membuat akun staf toko atau customer',
    }
  }
  return { ok: true }
}
