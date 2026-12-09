import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Chat Templates, Accurate Online/Offline Status, Simple Header, & Order Link in Bubble', () => {
  const chatTemplateModalPath = path.resolve(
    'src/components/chat/chat-template-modal.tsx'
  )
  const chatTemplatesApiPath = path.resolve(
    'src/app/api/admin/chat/templates/route.ts'
  )
  const adminChatPagePath = path.resolve(
    'src/app/dashboard/admin/chat/page.tsx'
  )
  const customerChatPagePath = path.resolve(
    'src/app/dashboard/customer/chat/page.tsx'
  )
  const chatHeaderPath = path.resolve(
    'src/components/customer/chat/chat-header.tsx'
  )
  const chatBubblePath = path.resolve(
    'src/components/customer/chat/chat-message-bubble.tsx'
  )
  const chatRoomCardPath = path.resolve(
    'src/components/customer/chat/chat-room-card.tsx'
  )

  it('1. Image 1 - Chat Template Modal: Mendukung balasan cepat, tambah, edit, hapus, dan integrasi admin chat', () => {
    const modalContent = fs.readFileSync(chatTemplateModalPath, 'utf8')
    expect(modalContent).toContain('Template Balasan Cepat')
    expect(modalContent).toContain('handleSaveTemplate')
    expect(modalContent).toContain('handleDeleteTemplate')
    expect(modalContent).toContain('onSelectTemplate')

    const apiContent = fs.readFileSync(chatTemplatesApiPath, 'utf8')
    expect(apiContent).toContain('DEFAULT_TEMPLATES')
    expect(apiContent).toContain('chat_templates')

    const adminChatContent = fs.readFileSync(adminChatPagePath, 'utf8')
    expect(adminChatContent).toContain('ChatTemplateModal')
    expect(adminChatContent).toContain('Template Chat')
  })

  it('2. Image 2 - Online/Idle/Offline Status Dot 3-Level di Kanan Atas Avatar (tanpa pill teks Online/Offline)', () => {
    const statusContent = fs.readFileSync(
      path.resolve('src/lib/chat-status.ts'),
      'utf8'
    )
    expect(statusContent).toContain('10 * 60 * 1000')
    expect(statusContent).toContain('60 * 60 * 1000')

    const emptyAndDotContent = fs.readFileSync(
      path.resolve('src/components/chat/brand-chat-empty-state.tsx'),
      'utf8'
    )
    expect(emptyAndDotContent).toContain('-right-0.5 -top-0.5')
    expect(emptyAndDotContent).toContain('bg-emerald-500')
    expect(emptyAndDotContent).toContain('bg-amber-400')
    expect(emptyAndDotContent).toContain('bg-slate-400')

    const cardContent = fs.readFileSync(chatRoomCardPath, 'utf8')
    expect(cardContent).toContain('getChatPresenceStatus')
    expect(cardContent).toContain('<ChatPresenceDot')

    const headerContent = fs.readFileSync(chatHeaderPath, 'utf8')
    expect(headerContent).toContain('<ChatPresenceDot')
    expect(headerContent).not.toContain('>Online<')
    expect(headerContent).not.toContain('>Offline<')

    const msgListContent = fs.readFileSync(
      path.resolve('src/components/customer/chat/chat-message-list.tsx'),
      'utf8'
    )
    expect(msgListContent).toContain('<BrandChatEmptyState />')
    expect(msgListContent).not.toContain('Mulai Percakapan Langsung')
  })

  it('3. Image 3 - Header Chat Purna Jual: Langsung menampilkan nama penanggung jawab tanpa deskripsi bertele-tele', () => {
    const pageContent = fs.readFileSync(customerChatPagePath, 'utf8')
    expect(pageContent).toContain(
      "selectedRoom?.claimedBy?.name || 'Budi Santoso (After Sales Roxy Group)'"
    )

    const headerContent = fs.readFileSync(chatHeaderPath, 'utf8')
    expect(headerContent).toContain('Layanan Purna Jual &amp; Garansi Terpusat')
    expect(headerContent).not.toContain('Admin After Sales: Budi Santoso')
  })

  it('4. Image 4 - Tombol "Rincian Pesanan" di Bubble Chat: Membawa pengguna langsung ke halaman rincian pesanan', () => {
    const bubbleContent = fs.readFileSync(chatBubblePath, 'utf8')
    expect(bubbleContent).toContain(
      '/dashboard/customer/orders/${orderId || orderNumber}'
    )
    expect(bubbleContent).toContain('Rincian Pesanan')
    expect(bubbleContent).toMatch(
      /<Link[\s\S]*href=\{`\/dashboard\/customer\/orders\/\$\{orderId \|\| orderNumber\}`\}[\s\S]*Rincian Pesanan/
    )
  })
})
