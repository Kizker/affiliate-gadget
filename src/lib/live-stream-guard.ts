import { auth } from '@/auth'
import prisma from '@/lib/db'

export type StreamHostCheck =
  | { ok: true; userId: string; role: string }
  | { ok: false; status: number; error: string }

/**
 * Memastikan pemanggil adalah host/pengelola sah dari live stream:
 * - SUPER_ADMIN / ADMIN: boleh.
 * - STORE_ADMIN: hanya untuk stream milik tokonya sendiri.
 */
export async function requireStreamHost(
  streamId: string
): Promise<StreamHostCheck> {
  const session = await auth()
  if (!session?.user?.id) {
    return { ok: false, status: 401, error: 'Tidak terautentikasi' }
  }
  const role = String(session.user.role || '')
  if (!['STORE_ADMIN', 'ADMIN', 'SUPER_ADMIN'].includes(role)) {
    return { ok: false, status: 403, error: 'Akses ditolak' }
  }
  const stream = await prisma.liveStream.findUnique({
    where: { id: streamId },
    select: { storeId: true, hostId: true },
  })
  if (!stream) {
    return { ok: false, status: 404, error: 'Sesi live tidak ditemukan' }
  }
  if (role === 'STORE_ADMIN') {
    const dbUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { storeId: true },
    })
    const owns =
      stream.hostId === session.user.id ||
      (!!dbUser?.storeId && stream.storeId === dbUser.storeId)
    if (!owns) {
      return { ok: false, status: 404, error: 'Sesi live tidak ditemukan' }
    }
  }
  return { ok: true, userId: session.user.id, role }
}
