import { prisma, insert, ctx, int, pick, chance, sample, rnd, weighted, daysAgo, addMs, round1000 } from './lib.mjs'
import { IMG, REVIEW_TEXT, SELLER_REPLY } from './data.mjs'

const NOW = new Date()
const pad = (n, l = 4) => String(n).padStart(l, '0')
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '')

export async function vouchers() {
  console.log('5) Voucher')
  const now = new Date()
  const defs = [
    ['GADGETBARU10', 'Diskon 10% pengguna baru', 'PERCENTAGE', 10, null, 300000, 0, 2000000, 500, null],
    ['HEMAT50K', 'Potongan Rp 50.000', 'FIXED_AMOUNT', 0, 50000, 1500000, 0, null, 800, null],
    ['SUPERGADGET', 'Super Gadget 5% max Rp 400.000', 'PERCENTAGE', 5, null, 5000000, 0, 400000, 300, null],
    ['GAJIAN25', 'Promo gajian diskon 7%', 'PERCENTAGE', 7, null, 3000000, 0, 600000, 400, null],
    ['FREEONGKIR', 'Potongan ongkir Rp 25.000', 'FIXED_AMOUNT', 0, 25000, 1000000, 0, null, 1000, null],
    ['ROXYSPECIAL', 'Spesial Roxy Mas 8%', 'PERCENTAGE', 8, null, 4000000, 0, 700000, 150, 'roxy'],
    ['SBYHEMAT', 'Hemat Surabaya Rp 100.000', 'FIXED_AMOUNT', 0, 100000, 3500000, 0, null, 120, 'sby'],
    ['BANDUNG15', 'Bandung Kreatif 6%', 'PERCENTAGE', 6, null, 2500000, 0, 350000, 120, 'bdg'],
    ['MEDANMANTAP', 'Medan Mantap Rp 75.000', 'FIXED_AMOUNT', 0, 75000, 2000000, 0, null, 100, 'mdn'],
    ['LEBARAN2026', 'Promo Lebaran (berakhir)', 'PERCENTAGE', 12, null, 2000000, 0, 800000, 200, null, true],
    ['NONAKTIF77', 'Voucher dinonaktifkan', 'PERCENTAGE', 9, null, 1000000, 0, 300000, 100, null, false, true],
    ['AKHIRTAHUN', 'Akhir Tahun 10%', 'PERCENTAGE', 10, null, 5000000, 0, 1000000, 250, null],
  ]
  const rows = defs.map(([code, description, discountType, pct, amt, min, , max, quota, storeKey, expired, inactive], i) => ({
    id: `sd_vc_${i + 1}`, code, description, discountType, discountPercent: pct, discountAmount: amt, maxDiscountAmount: max, minimumPurchase: min, totalQuota: quota,
    usedCount: 0, usagePerUser: 2, storeId: storeKey ? ctx.stores.find((s) => s.key === storeKey).id : null, isActive: !inactive,
    validFrom: daysAgo(expired ? 200 : 60), validUntil: expired ? daysAgo(30) : daysAgo(-120), createdAt: daysAgo(210), updatedAt: now,
  }))
  await insert('voucher', rows)
  const dbVouchers = await prisma.voucher.findMany({ where: { code: { in: rows.map((r) => r.code) } } })
  ctx.vouchers = dbVouchers
}

const COURIER = (sameCity) => (sameCity && chance(0.4) ? ['GOJEK', 'INSTANT'] : weighted([[['JNE', 'REG'], 6], [['JNE', 'YES'], 2]]))
const REGION_NEAR = (s, c) => s.region === c._region

function statusFor(age) {
  if (age < 1) return weighted([['PENDING_PAYMENT', 5], ['PAID', 4], ['CANCELLED', 1]])
  if (age < 3) return weighted([['PENDING_PAYMENT', 1], ['PAID', 3], ['IN_PROGRESS', 4], ['SHIPPED', 3], ['CANCELLED', 1]])
  if (age < 7) return weighted([['SHIPPED', 4], ['IN_PROGRESS', 2], ['COMPLETED', 3], ['CANCELLED', 1]])
  if (age < 14) return weighted([['COMPLETED', 8], ['SHIPPED', 1], ['CANCELLED', 1], ['COMPLAINED', 1], ['RETURNED', 1]])
  return weighted([['COMPLETED', 80], ['CANCELLED', 7], ['RETURNED', 6], ['COMPLAINED', 4], ['SHIPPED', 0]])
}

export async function orders() {
  console.log('6) Pesanan, item, pembayaran, invoice, garansi')
  const now = new Date()
  const O = [], OI = [], PAY = [], INV = [], WAR = [], VU = []
  const vcUse = {}
  const total = 1100
  const wStores = ctx.stores.flatMap((s) => Array(s.weight).fill(s))
  ctx.orders = []
  for (let n = 1; n <= total; n++) {
    const age = Math.floor(Math.pow(rnd(), 1.5) * 180)
    let created = new Date(daysAgo(age).getTime() - int(0, 86000) * 1000)
    const cust = pick(ctx.customers)
    const near = ctx.stores.filter((s) => REGION_NEAR(s, cust))
    const store = near.length && chance(0.55) ? pick(near) : pick(wStores)
    if (!store.products?.length) continue
    const status = statusFor(age)
    const forcePendingVa = status === 'PENDING_PAYMENT'
    if (forcePendingVa) created = new Date(NOW.getTime() - int(20, 18 * 60) * 60000)
    const items = []
    const main = pick(store.products)
    const mv = pick(main.variants)
    items.push({ p: main, v: mv, q: chance(0.08) ? 2 : 1 })
    if (chance(0.25)) {
      const acc = store.products.filter((p) => p.category === 'Audio' || p.category === 'Smartwatch')
      if (acc.length) { const a = pick(acc); items.push({ p: a, v: pick(a.variants), q: 1 }) }
    }
    const subtotal = items.reduce((a, i) => a + i.v.price * i.q, 0)
    const cost = items.reduce((a, i) => a + (i.v.costPrice || 0) * i.q, 0)
    const [courierCode, courierService] = COURIER(cust.city === store.city)
    const shipping = courierCode === 'GOJEK' ? int(15, 45) * 1000 : weighted([[18000, 3], [25000, 3], [38000, 2], [52000, 1], [75000, 1]])
    const insuranceFee = Math.round(subtotal * 0.002)
    let discount = 0, voucher = null
    if (chance(0.22) && status !== 'CANCELLED') {
      const ok = ctx.vouchers.filter((v) => v.isActive && v.validUntil > created && v.validFrom < created && subtotal >= v.minimumPurchase && (!v.storeId || v.storeId === store.id) && (vcUse[v.id] || 0) < v.totalQuota)
      if (ok.length) {
        voucher = pick(ok)
        discount = voucher.discountType === 'PERCENTAGE' ? Math.min(Math.round((subtotal * voucher.discountPercent) / 100), voucher.maxDiscountAmount || Infinity) : voucher.discountAmount
        vcUse[voucher.id] = (vcUse[voucher.id] || 0) + 1
      }
    }
    const after = subtotal - discount
    const vatOn = store.isPkp
    const dpp = vatOn ? Math.round(after / 1.11) : after
    const vat = vatOn ? after - dpp : 0
    const commissionAmount = Math.round((subtotal * store.commissionRate) / 100)
    const pph22 = created > daysAgo(150) ? Math.round(after * 0.005) : 0
    const total_ = after + shipping + insuranceFee
    const id = `sd_o_${n}`
    const orderNumber = `SPR-${ymd(created)}-${pad(n, 5)}A${int(10, 99)}`
    const flow = { paidAt: addMs(created, int(3, 40) * 60000) }
    flow.shipAt = addMs(flow.paidAt, int(4, 30) * 3600000)
    flow.doneAt = addMs(flow.shipAt, int(2, 6) * 86400000)
    const isPaidLike = !['PENDING_PAYMENT', 'CANCELLED'].includes(status)
    const hasTrack = ['SHIPPED', 'COMPLETED', 'COMPLAINED', 'RETURNED'].includes(status)
    const done = ['COMPLETED', 'COMPLAINED', 'RETURNED'].includes(status)
    const completedAt = done ? flow.doneAt : null
    const via = forcePendingVa ? pick(['bca', 'mandiri', 'bri', 'bni']) : weighted([['qris', 3], ['bca', 3], ['mandiri', 2], ['bri', 1], ['bni', 1], ['manual', 1]])
    const payNotes = via === 'manual' ? null : JSON.stringify({ type: via === 'qris' ? 'qris' : `${via}_va`, grossAmount: total_, expiryTime: addMs(created, (via === 'qris' ? 15 * 60000 : 24 * 3600000)).toISOString(), vaNumber: via === 'qris' ? undefined : `${via === 'bca' ? '39' : '88'}${int(1000000000, 9999999999)}`, qrString: via === 'qris' ? `00020101021226670016COM.NOBUBANK.WWW01189360050300000879140214${int(100000000, 999999999)}` : undefined })
    const o = {
      id, orderNumber, userId: cust.id, storeId: store.id, status, subtotal, tax: vat, dppAmount: dpp, vatRate: vatOn ? 11 : 0, taxTypeApplied: 'INCLUSIVE',
      taxDetails: pph22 ? [{ id: 'PPH22_ECOMMERCE', code: 'PPh Pasal 22 PMSE', name: 'PPh Pasal 22 PMSE', shortName: 'PPh 22 (0.5%)', rate: 0.5, amount: pph22, ebillingKapKjs: 'KAP 411122 - KJS 910' }] : [],
      shippingCost: shipping, totalWeightGram: items.reduce((a, i) => a + 500 * i.q, 0), voucherId: voucher?.id || null, voucherCode: voucher?.code || null, discountAmount: discount,
      insuranceRate: 0.2, insuranceFee, commissionRate: store.commissionRate, commissionAmount, courierCode, courierService,
      trackingNumber: hasTrack || status === 'IN_PROGRESS' && chance(0.3) ? `${courierCode === 'JNE' ? 'JNE' : 'GK'}${int(10000000000, 99999999999)}` : null,
      warrantyExpiryDate: done ? addMs(completedAt, 30 * 86400000) : null, total: total_,
      notes: `Penerima: ${cust.name} (${cust.phone}). ${chance(0.3) ? 'Mohon packing kayu + bubble wrap tebal.' : ''}`.trim(),
      completedAt, customerConfirmedAt: done && status !== 'COMPLAINED' ? completedAt : null, createdAt: created, updatedAt: done ? completedAt : isPaidLike ? flow.paidAt : created,
    }
    O.push(o)
    items.forEach((it, k) => OI.push({ id: `sd_oi_${n}_${k}`, orderId: id, type: 'PRODUCT', productId: it.p.id, variantId: it.v.id, variantName: it.v.name, quantity: it.q, price: it.v.price, costPrice: it.v.costPrice || 0, subtotal: it.v.price * it.q, createdAt: created, updatedAt: created }))
    PAY.push({
      id: `sd_pay_${n}`, orderId: id, method: via === 'manual' ? 'MANUAL_TRANSFER' : 'MIDTRANS', amount: total_, status: isPaidLike ? 'VERIFIED' : status === 'CANCELLED' ? 'REJECTED' : 'PENDING',
      verifiedAt: isPaidLike ? flow.paidAt : null, verifiedBy: isPaidLike ? (via === 'manual' ? store.admin.id : 'midtrans') : null, notes: status === 'CANCELLED' ? (payNotes ? `${payNotes} - Pembayaran dibatalkan` : 'Dibatalkan') : payNotes, createdAt: created, updatedAt: created,
    })
    if (isPaidLike) INV.push({ id: `sd_inv_${n}`, orderId: id, invoiceNumber: `INV/${ymd(created)}/${pad(n, 5)}`, createdAt: flow.paidAt, updatedAt: flow.paidAt })
    if (done) WAR.push({ id: `sd_war_${n}`, orderId: id, startDate: completedAt, endDate: addMs(completedAt, 30 * 86400000), isActive: addMs(completedAt, 30 * 86400000) > now, createdAt: completedAt, updatedAt: completedAt })
    if (voucher) VU.push({ id: `sd_vu_${n}`, voucherId: voucher.id, userId: cust.id, orderId: id, discountApplied: discount, usedAt: created })
    ctx.orders.push({ ...o, _store: store, _cust: cust, _items: items, _cost: cost, _flow: flow })
  }
  await insert('order', O)
  await insert('orderItem', OI)
  await insert('payment', PAY)
  await insert('invoice', INV)
  await insert('warranty', WAR)
  await insert('voucherUsage', VU)
  for (const v of ctx.vouchers) if (vcUse[v.id]) await prisma.voucher.update({ where: { id: v.id }, data: { usedCount: vcUse[v.id] } })

  // ringkasan total penjualan toko & produk
  const sold = {}
  ctx.orders.filter((o) => ['COMPLETED', 'COMPLAINED'].includes(o.status)).forEach((o) => o._items.forEach((i) => (sold[o.storeId] = (sold[o.storeId] || 0) + i.q)))
  for (const s of ctx.stores) await prisma.store.update({ where: { id: s.id }, data: { totalSales: sold[s.id] || 0 } })
  const c = {}
  ctx.orders.forEach((o) => (c[o.status] = (c[o.status] || 0) + 1))
  console.log('  status:', JSON.stringify(c))
}
