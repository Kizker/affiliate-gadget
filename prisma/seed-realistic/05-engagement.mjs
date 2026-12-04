import { prisma, insert, ctx, int, pick, chance, sample, rnd, weighted, daysAgo, addMs, slug } from './lib.mjs'
import { IMG, BLOG } from './data.mjs'

const NOW = new Date()

export async function engagement() {
  console.log('8) Chat, notifikasi, livestream, iklan')
  const now = new Date()
  const rooms = [], msgs = []
  // Chat toko-pelanggan (berbasis pesanan)
  const seen = new Set()
  let rn = 0
  for (const o of ctx.orders) {
    if (rn >= 140) break
    const key = `${o.userId}_${o.storeId}`
    if (seen.has(key) || !chance(0.16)) continue
    seen.add(key)
    rn++
    const rid = `sd_room_${rn}`
    const base = addMs(o.createdAt, 3600000)
    const it = o._items[0]
    const isAfter = ['RETURNED', 'COMPLAINED'].includes(o.status)
    const replier = isAfter ? ctx.stores.find((s) => s.id === o.storeId).admin : o._store.admin
    rooms.push({ id: rid, customerId: o.userId, storeId: o.storeId, orderId: o.id, claimedById: replier.id, claimedAt: base, lastMessageAt: base, createdAt: base, updatedAt: base })
    const ref = { type: 'order_reference', orderId: o.id, orderNumber: o.orderNumber, status: o.status, orderTotal: o.total, productName: it.p.name, variantName: it.v.name, productImage: it.p.images[0], note: '' }
    const lines = isAfter
      ? [['c', 'Halo kak, unit yang saya terima ada kendala. Mohon dibantu ya.'], ['s', 'Halo kak, mohon maaf atas ketidaknyamanannya. Boleh kirim foto/video kendalanya?'], ['c', 'Sudah saya ajukan retur lewat halaman pesanan kak.'], ['s', 'Baik kak, tim after sales kami sedang memproses pengajuan Anda.']]
      : [['c', 'Halo kak, apakah unit ini ready? Battery health berapa persen?'], ['s', 'Halo kak, ready stock ya. Battery health 90% ke atas, fullset original.'], ['c', 'Oke kak, saya order sekarang. Tolong packing aman ya.'], ['s', 'Siap kak, pesanan akan segera kami proses. Terima kasih!']]
    msgs.push({ id: `sd_msg_${rn}_0`, roomId: rid, senderId: o.userId, content: JSON.stringify(ref), messageType: 'order_reference', isRead: true, createdAt: base, updatedAt: base })
    lines.forEach(([who, text], k) => msgs.push({ id: `sd_msg_${rn}_${k + 1}`, roomId: rid, senderId: who === 'c' ? o.userId : replier.id, content: text, messageType: 'text', isRead: true, createdAt: addMs(base, (k + 1) * 420000), updatedAt: addMs(base, (k + 1) * 420000) }))
  }
  // Chat CS platform
  for (let i = 0; i < 12; i++) {
    const c = pick(ctx.customers)
    const rid = `sd_room_cs_${i + 1}`
    const t = daysAgo(int(0, 40))
    rooms.push({ id: rid, customerId: c.id, storeId: null, claimedById: ctx.superAdmin.id, claimedAt: t, lastMessageAt: t, createdAt: t, updatedAt: t })
    ;[[c.id, 'Halo admin, bagaimana cara klaim garansi 30 hari?'], [ctx.superAdmin.id, 'Halo kak, klaim garansi bisa diajukan dari halaman Detail Pesanan > Klaim Garansi.'], [c.id, 'Baik, terima kasih banyak kak.']].forEach(([s, text], k) => msgs.push({ id: `sd_msg_cs_${i}_${k}`, roomId: rid, senderId: s, content: text, messageType: 'text', isRead: i > 3, createdAt: addMs(t, k * 300000), updatedAt: addMs(t, k * 300000) }))
  }
  await insert('adminChatRoom', rooms)
  await insert('adminChatMessage', msgs)
  for (const r of rooms) {
    const last = msgs.filter((m) => m.roomId === r.id).pop()
    if (last) await prisma.adminChatRoom.update({ where: { id: r.id }, data: { lastMessageAt: last.createdAt } })
  }

  // Notifikasi
  const notifs = []
  ctx.orders.slice(0, 500).forEach((o, i) => {
    const read = (NOW - o.createdAt) / 86400000 > 2
    const title = { PENDING_PAYMENT: 'Menunggu Pembayaran', PAID: 'Pembayaran Diterima', IN_PROGRESS: 'Pesanan Diproses', SHIPPED: 'Pesanan Dikirim', COMPLETED: 'Pesanan Selesai', CANCELLED: 'Pesanan Dibatalkan', RETURNED: 'Pengembalian Diproses', COMPLAINED: 'Klaim Garansi Diproses' }[o.status]
    notifs.push({ id: `sd_nt_${i}`, userId: o.userId, type: ['SHIPPED'].includes(o.status) ? 'ORDER_SHIPPED' : o.status === 'COMPLETED' ? 'ORDER_DELIVERED' : o.status === 'PAID' ? 'PAYMENT_VERIFIED' : 'ORDER_STATUS_CHANGED', title, message: `Pesanan #${o.orderNumber}: ${title.toLowerCase()}.`, link: `/dashboard/customer/orders/${o.id}`, isRead: read, createdAt: o.updatedAt, updatedAt: o.updatedAt })
    if (['PAID', 'PENDING_PAYMENT'].includes(o.status)) notifs.push({ id: `sd_nta_${i}`, userId: o._store.admin.id, type: 'ORDER_CREATED', title: 'Pesanan Baru Masuk', message: `Pesanan baru #${o.orderNumber} dari ${o._cust.name}.`, link: '/dashboard/admin/orders', isRead: false, createdAt: o.createdAt, updatedAt: o.createdAt })
  })
  await insert('notification', notifs)

  // Livestream
  const LS = [], LC = [], phone = IMG.phoneApple
  const cmt = ['Kak ready iPhone 15 Pro Max?', 'Harganya bisa nego?', 'Battery health berapa kak?', 'Garansi 30 hari ya kak?', 'Keren unitnya, mulus banget', 'Ongkir ke Medan berapa?', 'Fix order kak!', 'Ada warna lain?']
  ctx.stores.slice(0, 8).forEach((s, i) => {
    ;['ENDED', 'ENDED'].concat(i === 0 ? ['SCHEDULED'] : []).forEach((st, k) => {
      const id = `sd_live_${i}_${k}`
      const start = daysAgo(st === 'SCHEDULED' ? -3 : int(2, 60))
      LS.push({ id, storeId: s.id, hostId: s.admin.id, title: pick([`Live Flash Sale ${s.ci_city.city}`, 'Cuci Gudang iPhone Second Like New', 'Bedah Unit Samsung Flagship Bergaransi']), description: 'Siaran langsung penjualan gadget second bergaransi 30 hari.', coverImage: pick([...phone, ...IMG.phoneSamsung]), streamUrl: 'livekit://seed', status: st, scheduledAt: start, startedAt: st === 'ENDED' ? start : null, endedAt: st === 'ENDED' ? addMs(start, int(1, 3) * 3600000) : null, viewerCount: st === 'ENDED' ? int(40, 420) : 0, featuredProductIds: sample(s.products, 3).map((p) => p.id), livekitRoomName: `seed-${id}`, createdAt: start, updatedAt: start })
      if (st === 'ENDED') sample(ctx.customers, 8).forEach((u, j) => LC.push({ id: `sd_lc_${i}_${k}_${j}`, streamId: id, userId: u.id, userName: u.name, userAvatar: u.image, message: pick(cmt), type: 'CHAT', createdAt: addMs(start, (j + 1) * 240000) }))
    })
  })
  await insert('liveStream', LS)
  await insert('liveStreamComment', LC)

  // Iklan (level 1 hanya 1 aktif; level 2 beberapa)
  const ads = []
  const heroStore = ctx.stores[0]
  const existingHero = await prisma.internalAd.count({
    where: { placement: 'HOMEPAGE_HERO', status: 'APPROVED', isActive: true, OR: [{ endDate: null }, { endDate: { gt: now } }] },
  })
  ads.push({ id: 'sd_ad_hero', storeId: heroStore.id, productId: heroStore.products[0].id, title: 'Flash Sale Gadget Second Bergaransi', subtitle: 'Hemat hingga 30% - Garansi Toko 30 Hari', bannerUrl: IMG.adBanner[0], targetUrl: `/toko/${heroStore.slug}`, placement: 'HOMEPAGE_HERO', startDate: daysAgo(3), endDate: daysAgo(-27), isActive: existingHero === 0, status: existingHero === 0 ? 'APPROVED' : 'PENDING', priority: 10, clicks: int(80, 400), impressions: int(3000, 12000), createdAt: daysAgo(4), updatedAt: now })
  ctx.stores.slice(1, 9).forEach((s, i) => {
    const p = s.products[i % s.products.length]
    ads.push({ id: `sd_ad_l2_${i}`, storeId: s.id, productId: p.id, title: p.name, subtitle: `Promo ${s.ci_city.city}`, bannerUrl: p.images[0], targetUrl: `/toko/${s.slug}`, placement: 'PROMOTED_LIST', startDate: daysAgo(int(2, 10)), endDate: daysAgo(-int(5, 40)), isActive: true, status: 'APPROVED', priority: int(1, 9), clicks: int(10, 180), impressions: int(400, 6000), createdAt: daysAgo(12), updatedAt: now })
  })
  ;[['PENDING', null], ['PENDING', null], ['REJECTED', 'Banner tidak sesuai ketentuan resolusi minimum.']].forEach(([st, why], i) => {
    const s = ctx.stores[9 + i]
    ads.push({ id: `sd_ad_x_${i}`, storeId: s.id, title: `Pengajuan Iklan ${s.ci_city.city}`, subtitle: 'Menunggu review', bannerUrl: IMG.adBanner[(i + 3) % IMG.adBanner.length], targetUrl: `/toko/${s.slug}`, placement: i === 0 ? 'HOMEPAGE_HERO' : 'PROMOTED_LIST', startDate: daysAgo(-1), endDate: daysAgo(-8), isActive: false, status: st, rejectionReason: why, priority: 0, createdAt: daysAgo(1), updatedAt: now })
  })
  await insert('internalAd', ads)
}

export async function finance() {
  console.log('9) Penarikan saldo, keranjang, artikel, LCD, template, tugas')
  const now = new Date()
  const W = []
  let wn = 0
  for (const s of ctx.stores) {
    const net = ctx.orders.filter((o) => o.storeId === s.id && o.status === 'COMPLETED' && (NOW - o.completedAt) / 86400000 > 5).reduce((a, o) => a + o.subtotal - o.discountAmount - o.commissionAmount, 0)
    const n = int(2, 5)
    for (let k = 0; k < n; k++) {
      wn++
      const amount = Math.round((net * (0.08 + rnd() * 0.12)) / 10000) * 10000
      if (amount < 500000) continue
      const st = k === 0 && chance(0.4) ? 'PENDING' : chance(0.1) ? 'REJECTED' : 'SUCCESS'
      const t = daysAgo(int(3, 120))
      W.push({ id: `sd_wd_${wn}`, refNumber: `WD-${t.toISOString().slice(0, 10).replace(/-/g, '')}-${String(wn).padStart(4, '0')}`, storeId: s.id, storeName: s.name, companyName: s.companyName, bankName: 'Bank Mandiri', accountNumber: String(int(1000000000, 9999999999)), accountName: s.companyName.toUpperCase(), amount, status: st, requestedBy: s.admin.name, adminNotes: st === 'REJECTED' ? 'Rekening tidak sesuai nama badan usaha.' : null, processedAt: st === 'PENDING' ? null : t, completedAt: st === 'SUCCESS' ? t : null, createdAt: t, updatedAt: t })
    }
  }
  await insert('storeWithdrawal', W)

  const carts = [], items = []
  sample(ctx.customers, 30).forEach((u, i) => {
    carts.push({ id: `sd_cart_${i}`, userId: u.id, createdAt: now, updatedAt: now })
    const st = pick(ctx.stores)
    sample(st.products, int(1, 3)).forEach((p, k) => { const v = pick(p.variants); items.push({ id: `sd_ci_${i}_${k}`, cartId: `sd_cart_${i}`, type: 'PRODUCT', productId: p.id, variantId: v.id, quantity: 1, createdAt: now, updatedAt: now }) })
  })
  await insert('cart', carts)
  await insert('cartItem', items)

  const arts = BLOG.map(([title, category, tags], i) => ({
    id: `sd_art_${i + 1}`, slug: `${slug(title)}-${i + 1}`, title, excerpt: `${title} - panduan ringkas dari tim Affiliate Gadget.`,
    content: `<p>${title}. Pastikan Anda memeriksa kondisi fisik, battery health, IMEI, dan garansi toko sebelum membeli.</p><p>Di Affiliate Gadget, setiap unit lolos uji 30 titik teknisi dan bergaransi 30 hari tukar unit.</p>`,
    coverImage: IMG[['phoneApple', 'phoneApple', 'phoneSamsung', 'phoneAndroid', 'laptop', 'audio', 'laptop', 'phoneSamsung'][i]][0], category, tags, isPublished: i !== 7, publishedAt: daysAgo(10 + i * 9), createdAt: daysAgo(12 + i * 9), updatedAt: now,
  }))
  await insert('article', arts)

  if ((await prisma.lcdEstimate.count()) === 0) {
    const L = []
    ;[['Apple', ['iPhone 11', 'iPhone 12', 'iPhone 13', 'iPhone 14 Pro'], 1100000], ['Samsung', ['Galaxy S21', 'Galaxy S23', 'Galaxy A54'], 950000], ['Xiaomi', ['Redmi Note 12', 'POCO F5'], 520000], ['Oppo', ['Reno 10'], 600000], ['Vivo', ['V27'], 560000]].forEach(([brand, models, base]) => models.forEach((m, i) => ['Original OLED', 'Incell OEM'].forEach((q, k) => L.push({ id: `sd_lcd_${brand}_${i}_${k}`, brand, modelName: m, qualityType: q, estimatedPrice: Math.round((base * (1 + i * 0.25) * (k ? 0.55 : 1)) / 10000) * 10000, durationHours: 2, warrantyDays: 30, createdAt: now, updatedAt: now }))))
    await insert('lcdEstimate', L)
  }

  await insert('chatTemplate', ctx.stores.flatMap((s) => [['Sapaan', 'Halo kak, terima kasih sudah menghubungi toko kami. Ada yang bisa dibantu?'], ['Ready Stock', 'Unit ready stock kak, kondisi sesuai deskripsi dan bergaransi 30 hari.'], ['Proses Kirim', 'Pesanan sedang kami packing dan segera diserahkan ke kurir ya kak.']].map(([title, content], k) => ({ id: `sd_tpl_${s.key}_${k}`, storeId: s.id, userId: s.admin.id, title, content, category: 'Umum', sortOrder: k, createdAt: now, updatedAt: now }))))
  await insert('auditLog', ctx.stores.slice(0, 6).flatMap((s, i) => [0, 1, 2].map((k) => ({ id: `sd_log_${i}_${k}`, userId: s.admin.id, action: pick(['UPDATE_PRODUCT_PRICE', 'CHANGE_ORDER_STATUS', 'STORE_SETTINGS_UPDATE']), entityType: 'Store', entityId: s.id, details: { note: 'Data seed' }, createdAt: daysAgo(int(1, 60)) }))))
}
