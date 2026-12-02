import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Superadmin Locked Monitoring on Mitra & Store Chats Test Suite', () => {
  const adminChatPagePath = path.join(
    process.cwd(),
    'src/app/dashboard/admin/chat/page.tsx'
  )
  const messagesApiPath = path.join(
    process.cwd(),
    'src/app/api/admin/chat/rooms/[roomId]/messages/route.ts'
  )

  it('1. Admin Chat Frontend: Superadmin terkunci (canReply = false) pada room Mitra Servis', () => {
    const content = fs.readFileSync(adminChatPagePath, 'utf-8')

    // Harus ada deteksi isSelectedMitraRoom
    expect(content).toContain('const isSelectedMitraRoom = useMemo(')
    expect(content).toContain("selectedRoom.claimedBy?.role === 'MITRA'")
    expect(content).toContain("m.messageType === 'service_reference'")

    // Jika isSelectedMitraRoom, canReply harus mengembalikan false bagi Superadmin
    expect(content).toContain('if (isSelectedMitraRoom) return false')

    // Banner mode pantau menyebutkan Mitra Servis
    expect(content).toContain('Mode Pantau:')
    expect(content).toContain('Mitra')
    expect(content).toContain('Servis / Admin Toko')
    expect(content).toContain('Superadmin hanya memiliki akses')
    expect(content).toContain('pantau (read-only) dan terkunci')
  })

  it('2. Messages API Backend: Superadmin diblokir (403 Forbidden) saat mencoba mengirim pesan ke room Mitra Servis', () => {
    const content = fs.readFileSync(messagesApiPath, 'utf-8')

    // Query room include messages untuk evaluasi konten servis
    expect(content).toContain("m.messageType === 'service_reference'")

    // Backend guard memblokir Superadmin pada room mitra
    expect(content).toContain("room.claimedBy?.role === 'MITRA'")
    expect(content).toContain('if (!isStoreHelp && !isCsPlatformRoom)')
    expect(content).toContain(
      'Superadmin hanya memiliki hak pantau (read-only) pada percakapan Mitra Servis, Toko Cabang, atau After Sales.'
    )
  })
})
