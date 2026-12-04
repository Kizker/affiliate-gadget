import { prisma, insert, ctx, int, pick, chance, sample, rnd, weighted, daysAgo, addMs } from './lib.mjs'
import { IMG, REVIEW_TEXT, SELLER_REPLY } from './data.mjs'

const RETURN_REASONS = [
  ['CACAT_FISIK', 'Cacat Fisik / Layar Pecah', 'Unit diterima dengan layar bergaris dan lecet dalam yang tidak ada di foto produk.'],
  ['MATI_TOTAL', 'Mati Total (DOA)', 'Unit tidak bisa menyala sama sekali sejak dibuka dari box, sudah dicoba charger berbeda.'],
  ['SALAH_VARIAN', 'Salah Varian / Warna / Memori', 'Varian yang diterima berbeda dengan yang dipesan di checkout.'],
  ['FUNGSI_RUSAK', 'Kerusakan Komponen / Fungsi', 'Speaker bawah tidak bunyi dan kamera belakang buram setelah dipakai 3 hari.'],
  ['AKSESORIS_KURANG', 'Aksesoris / Bonus Kurang', 'Charger bonus dan softcase tidak ada di dalam paket.'],
]
const BANKS = ['BCA', 'Bank Mandiri', 'BRI', 'BNI']

export async function feedback() {
  console.log('7) Ulasan produk, retur, komplain, tiket')
  const now = new Date()
  const R = [], RET = [], COMP = [], TIC = []
  const prodAgg = {}, storeAgg = {}
  for (const o of ctx.orders) {
    const store = o._store
    const done = ['COMPLETED', 'COMPLAINED', 'RETURNED'].includes(o.status)
    if (!done) continue
    const doneAt = o.completedAt
    // Ulasan produk
    if (['COMPLETED', 'COMPLAINED'].includes(o.status) && chance(0.58)) {
      const it = o._items[0]
      const rating = o.status === 'COMPLAINED' ? pick([1, 2, 3]) : weighted([[5, 62], [4, 24], [3, 8], [2, 4], [1, 2]])
      const media = chance(0.22) ? sample(it.p.images, int(1, 2)) : []
      const created = addMs(doneAt, int(2, 120) * 3600000)
      R.push({
        id: `sd_r_${o.id.slice(5)}`, userId: o._cust.id, orderId: o.id, productId: it.p.id, storeId: store.id, type: 'PRODUCT', rating, comment: pick(REVIEW_TEXT[rating]),
        variantName: it.v.name, images: media, videos: [], sellerReply: chance(0.5) ? pick(SELLER_REPLY) : null, helpfulCount: int(0, 22), createdAt: created, updatedAt: created,
      })
      R[R.length - 1].sellerReplyAt = R[R.length - 1].sellerReply ? addMs(created, int(1, 30) * 3600000) : null
      const pa = (prodAgg[it.p.id] = prodAgg[it.p.id] || [0, 0]); pa[0] += rating; pa[1]++
      const sa = (storeAgg[store.id] = storeAgg[store.id] || [0, 0]); sa[0] += rating; sa[1]++
    }
    // Retur
    const isReturn = o.status === 'RETURNED' || (o.status === 'COMPLAINED' && chance(0.4)) || (o.status === 'COMPLETED' && chance(0.012))
    if (isReturn) {
      const [reason, reasonLabel, description] = pick(RETURN_REASONS)
      const type = chance(0.65) ? 'REFUND' : 'REPLACEMENT'
      const age = (now - doneAt) / 86400000
      let status = o.status === 'RETURNED' ? weighted([['COMPLETED', 7], ['APPROVED', 1], ['REJECTED', 1]]) : weighted([['PENDING', 3], ['IN_REVIEW', 3], ['APPROVED', 2], ['REJECTED', 2]])
      if (age < 3) status = weighted([['PENDING', 6], ['IN_REVIEW', 3]])
      const it = o._items[0]
      const created = addMs(doneAt, int(1, 6) * 86400000)
      const arrived = ['COMPLETED', 'APPROVED'].includes(status) && chance(0.8)
      let storeResponse = null
      if (status === 'IN_REVIEW') storeResponse = '[Rekomendasi After Sales: DISETUJUI] Bukti unboxing valid, kendala sesuai laporan. Menunggu ACC Superadmin.'
      if (status === 'REJECTED') storeResponse = 'Pengajuan ditolak karena kerusakan akibat pemakaian pelanggan (bukan cacat bawaan unit).'
      if (arrived) storeResponse = `[Paket Fisik Tiba di Cabang] Dikonfirmasi pada ${created.toLocaleDateString('id-ID')}. Catatan QC: Kendala sesuai laporan pembeli.`
      RET.push({
        id: `sd_ret_${o.id.slice(5)}`, orderId: o.id, userId: o._cust.id, storeId: store.id, type, reason, reasonLabel, description, images: sample(it.p.images, int(1, 3)),
        bankName: type === 'REFUND' ? pick(BANKS) : null, bankAccountNumber: type === 'REFUND' ? String(int(1000000000, 9999999999)) : null, bankAccountName: type === 'REFUND' ? o._cust.name.toUpperCase() : null,
        refundAmount: type === 'REFUND' ? o.subtotal : null, status, storeResponse, returnCourier: ['APPROVED', 'COMPLETED', 'IN_REVIEW'].includes(status) ? 'JNE' : null,
        returnTrackingNumber: ['APPROVED', 'COMPLETED'].includes(status) ? `JNE${int(10000000000, 99999999999)}` : null, packageReceivedAt: arrived ? addMs(created, 3 * 86400000) : null,
        qcStatus: arrived ? 'PASSED' : null, qcNotes: arrived ? 'Unit diperiksa teknisi, kendala valid.' : null, resolvedAt: ['COMPLETED', 'REJECTED'].includes(status) ? addMs(created, 5 * 86400000) : null,
        createdAt: created, updatedAt: created,
      })
    }
    // Komplain garansi
    if (o.status === 'COMPLAINED' || (o.status === 'COMPLETED' && chance(0.025))) {
      const status = weighted([['OPEN', 3], ['IN_PROGRESS', 3], ['RESOLVED', 4], ['REJECTED', 1]])
      const subj = pick(['Baterai cepat habis', 'Layar berkedip', 'Kamera tidak fokus', 'Charging lambat', 'Sinyal sering hilang'])
      const created = addMs(doneAt, int(2, 20) * 86400000)
      COMP.push({
        id: `sd_cmp_${o.id.slice(5)}`, orderId: o.id, userId: o._cust.id, assignedToId: status === 'OPEN' ? null : store.admin.id, subject: subj,
        description: `${subj} sejak beberapa hari setelah unit diterima. Mohon dicek sesuai garansi toko 30 hari.`, images: sample(o._items[0].p.images, 2), status,
        resolution: status === 'RESOLVED' ? 'Unit sudah diperiksa teknisi dan diperbaiki tanpa biaya.' : null, rejectionNote: status === 'REJECTED' ? 'Kerusakan di luar cakupan garansi (human error).' : null,
        resolvedAt: ['RESOLVED', 'REJECTED'].includes(status) ? addMs(created, 3 * 86400000) : null, createdAt: created, updatedAt: created,
      })
      TIC.push({ id: `sd_tic_${o.id.slice(5)}`, orderId: o.id, warrantyId: `sd_war_${o.id.slice(5)}`, userId: o._cust.id, subject: subj, description: 'Tiket garansi 30 hari', status: status === 'OPEN' ? 'OPEN' : status === 'IN_PROGRESS' ? 'PENDING_APPROVAL' : status === 'RESOLVED' ? 'RESOLVED' : 'REJECTED', createdAt: created, updatedAt: created })
    }
  }
  await insert('review', R)
  await insert('returnRequest', RET)
  await insert('complaint', COMP)
  await insert('ticket', TIC)
  ctx.returns = RET

  for (const [pid, [sum, n]] of Object.entries(prodAgg)) await prisma.product.update({ where: { id: pid }, data: { rating: Math.round((sum / n) * 10) / 10, totalReview: n } })
  for (const [sid, [sum, n]] of Object.entries(storeAgg)) await prisma.store.update({ where: { id: sid }, data: { rating: Math.round((sum / n) * 10) / 10, totalReview: n } })
}
