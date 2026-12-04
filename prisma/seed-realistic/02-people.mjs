import { prisma, insert, ctx, hash, int, pick, chance, sample, rnd, daysAgo, slug } from './lib.mjs'
import { IMG, CITIES, FIRST_M, FIRST_F, LAST, MITRA_NAMES, MITRA_SERVICES, MITRA_REVIEW } from './data.mjs'
import { AVATAR_F, AVATAR_M } from './avatars.mjs'

const D = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']
const STREETS = ['Jl. Melati', 'Jl. Kenanga', 'Jl. Anggrek', 'Jl. Merdeka', 'Jl. Sudirman', 'Jl. Diponegoro', 'Jl. Ahmad Yani', 'Jl. Gatot Subroto', 'Jl. Pahlawan', 'Jl. Cendana']

export async function people() {
  console.log('3) Pelanggan, alamat, keranjang, perangkat')
  const now = new Date()
  const customers = []
  const NUM = 180
  for (let i = 0; i < NUM; i++) {
    const female = chance(0.5)
    const first = pick(female ? FIRST_F : FIRST_M)
    const last = pick(LAST)
    const c = pick(CITIES)
    const avatar = pick(female ? AVATAR_F : AVATAR_M)
    customers.push({
      id: `sd_c_${i + 1}`, name: `${first} ${last}`, username: `${first}.${last}${i}`.toLowerCase(),
      email: `${first}.${last}.${i + 1}@mail-seed.id`.toLowerCase(), phone: `0857${String(10000000 + i * 37).slice(0, 8)}`,
      password: hash.customer, role: 'CUSTOMER', gender: female ? 'Perempuan' : 'Laki-laki', image: avatar,
      address: `${pick(STREETS)} No. ${int(1, 99)}`, city: c.city, province: c.province, postalCode: c.zip,
      isActive: !chance(0.03), emailVerified: chance(0.9) ? now : null, birthDate: new Date(int(1975, 2005), int(0, 11), int(1, 28)),
      createdAt: daysAgo(int(10, 420)), updatedAt: now, _region: c.region, _c: c,
    })
  }
  await insert('user', customers.map(({ _region, _c, ...u }) => u))
  const existingCustIds = new Set((await prisma.user.findMany({ where: { id: { in: customers.map((c) => c.id) } }, select: { id: true } })).map((u) => u.id))
  ctx.customers = customers.filter((c) => existingCustIds.has(c.id))

  const addr = []
  customers.forEach((u) => {
    const n = chance(0.35) ? 2 : 1
    for (let k = 0; k < n; k++) {
      addr.push({
        id: `sd_addr_${u.id.slice(5)}_${k}`, userId: u.id, recipientName: u.name, phone: u.phone, label: k === 0 ? 'Rumah' : 'Kantor',
        fullAddress: `${pick(STREETS)} No. ${int(1, 99)}, RT 0${int(1, 9)}/RW 0${int(1, 9)}`, city: u._c.city, province: u._c.province,
        district: `Kec. ${pick(['Menteng', 'Cicendo', 'Gubeng', 'Medan Baru', 'Depok', 'Tebet', 'Coblong', 'Genteng'])}`, village: `Kel. ${pick(['Sukamaju', 'Mekarsari', 'Karangrejo', 'Cipete'])}`,
        postalCode: u._c.zip, latitude: u._c.lat + (rnd() - 0.5) * 0.06, longitude: u._c.lng + (rnd() - 0.5) * 0.06, isDefault: k === 0, createdAt: u.createdAt, updatedAt: now,
      })
    }
  })
  await insert('userAddress', addr)

  const devs = customers.slice(0, 60).map((u, i) => ({
    id: `sd_dev_${i}`, userId: u.id, deviceToken: `seed-device-${i}-${u.id}`, deviceType: pick(['mobile', 'mobile', 'desktop']),
    deviceLabel: pick(['Smartphone (Android 14)', 'Smartphone (iOS 17)', 'PC / Desktop (Windows 11)']), browser: pick(['Google Chrome', 'Safari', 'Firefox']),
    os: pick(['Android 14', 'iOS 17', 'Windows 11']), ipAddress: `36.${int(64, 90)}.${int(1, 250)}.${int(1, 250)}`, location: `${u._c.city}, Indonesia`,
    isTrusted: true, lastLoginAt: daysAgo(int(0, 30)), createdAt: u.createdAt,
  }))
  await insert('userDevice', devs)
}

export async function partners() {
  console.log('4) Mitra servis, teknisi, pendaftar toko')
  const now = new Date()
  // 16 mitra servis
  const mUsers = [], mitras = [], mSvc = [], mImg = [], mSch = []
  const statuses = ['APPROVED', 'APPROVED', 'APPROVED', 'APPROVED', 'APPROVED', 'APPROVED', 'APPROVED', 'APPROVED', 'APPROVED', 'APPROVED', 'APPROVED', 'APPROVED', 'APPROVED', 'PENDING', 'PENDING', 'REJECTED']
  statuses.forEach((st, i) => {
    const c = CITIES[(i * 3) % CITIES.length]
    const bn = `${pick(MITRA_NAMES)} ${c.city}`
    const uid = `sd_m_u_${i + 1}`
    const female = i % 3 === 0
    mUsers.push({
      id: uid, name: `${pick(female ? FIRST_F : FIRST_M)} ${pick(LAST)}`, email: `mitra.${slug(c.city)}.${i + 1}@mail-seed.id`, phone: `0838${String(20000000 + i * 91).slice(0, 8)}`,
      password: hash.customer, role: 'MITRA', mitraStatus: st, isActive: st === 'APPROVED', image: pick(female ? AVATAR_F : AVATAR_M), city: c.city, province: c.province, emailVerified: now, createdAt: daysAgo(int(60, 380)), updatedAt: now,
    })
    if (st === 'REJECTED') return
    const mid = `sd_mitra_${i + 1}`
    const imgs = sample(IMG.workshop, 6)
    mitras.push({
      id: mid, userId: uid, businessName: bn, tagline: pick(['Servis Kilat Bergaransi 30 Hari', 'Teknisi Bersertifikat, Sparepart Original', 'Bisa Ditunggu, Harga Transparan']),
      description: `${bn} adalah bengkel servis gadget rekanan resmi Affiliate Gadget. Teknisi berpengalaman, sparepart original, garansi servis 30 hari.`,
      banner: imgs[0], address: `${pick(STREETS)} No. ${int(10, 120)}, Ruko Niaga Blok ${pick(['A', 'B', 'C'])}`, city: c.city, province: c.province,
      latitude: c.lat + (rnd() - 0.5) * 0.04, longitude: c.lng + (rnd() - 0.5) * 0.04, phone: `0838${int(1000000, 9999999)}`, whatsapp: `62838${int(1000000, 9999999)}`,
      email: `cs.${slug(bn)}@mail-seed.id`, features: sample(['Parkir Gratis', 'Ruang Tunggu AC', 'Free Wi-Fi', 'Garansi 30 Hari', 'Bisa Ditunggu', 'Cek Gratis'], 5),
      weekdayHours: '09:00 - 20:00', weekendHours: '10:00 - 18:00', rating: 0, totalReview: 0, totalViews: int(300, 4000), totalInquiries: int(20, 300),
      isApproved: st === 'APPROVED', isActive: st === 'APPROVED', createdAt: daysAgo(int(50, 360)), updatedAt: now,
    })
    imgs.forEach((u, k) => mImg.push({ id: `sd_mi_${i + 1}_${k}`, mitraId: mid, url: u, isBanner: k === 0, createdAt: now, updatedAt: now }))
    sample(MITRA_SERVICES, int(4, 6)).forEach(([name, description, price], k) => mSvc.push({ id: `sd_ms_${i + 1}_${k}`, mitraId: mid, name, description, price, createdAt: now, updatedAt: now }))
    D.forEach((d, k) => mSch.push({ id: `sd_msc_${i + 1}_${k}`, mitraId: mid, day: d, openTime: '09:00', closeTime: k >= 5 ? '18:00' : '20:00', isClosed: k === 6 && chance(0.4), createdAt: now, updatedAt: now }))
  })
  await insert('user', mUsers)
  const validMUsers = new Set((await prisma.user.findMany({ where: { id: { in: mUsers.map((u) => u.id) } }, select: { id: true } })).map((u) => u.id))
  const validMitras = mitras.filter((m) => validMUsers.has(m.userId))
  const validMitraIds = new Set(validMitras.map((m) => m.id))
  await insert('mitra', validMitras)
  await insert('mitraImage', mImg.filter((x) => validMitraIds.has(x.mitraId)))
  await insert('mitraService', mSvc.filter((x) => validMitraIds.has(x.mitraId)))
  await insert('mitraSchedule', mSch.filter((x) => validMitraIds.has(x.mitraId)))
  ctx.mitras = validMitras

  const reviews = []
  const approved = validMitras.filter((m) => m.isApproved)
  for (const m of approved) {
    const n = int(8, 22)
    const revs = sample(ctx.customers, n)
    let sum = 0
    revs.forEach((u, k) => {
      const rating = pick([5, 5, 5, 5, 4, 4, 3])
      sum += rating
      reviews.push({ id: `sd_mr_${m.id.slice(9)}_${k}`, userId: u.id, mitraId: m.id, type: 'MITRA', rating, comment: pick(MITRA_REVIEW), images: chance(0.25) ? [pick(IMG.workshop)] : [], helpfulCount: int(0, 14), createdAt: daysAgo(int(2, 200)), updatedAt: now })
    })
    m._rating = Math.round((sum / n) * 10) / 10
    m._n = n
  }
  await insert('review', reviews)
  for (const m of approved) await prisma.mitra.update({ where: { id: m.id }, data: { rating: m._rating, totalReview: m._n } })

  // teknisi
  const techUsers = [], techs = [], svcs = []
  for (let i = 0; i < 10; i++) {
    const female = i % 4 === 0
    const uid = `sd_t_u_${i + 1}`
    techUsers.push({ id: uid, name: `${pick(female ? FIRST_F : FIRST_M)} ${pick(LAST)}`, email: `teknisi.${i + 1}@mail-seed.id`, phone: `0896${String(30000000 + i * 53).slice(0, 8)}`, password: hash.customer, role: 'TECHNICIAN', image: pick(female ? AVATAR_F : AVATAR_M), isActive: true, emailVerified: now, createdAt: daysAgo(int(80, 380)), updatedAt: now })
    techs.push({ id: `sd_tech_${i + 1}`, userId: uid, bio: 'Teknisi micro-soldering dan hardware tersertifikasi. Spesialis iPhone dan Android flagship.', experience: int(3, 12), specialties: sample(['Ganti LCD OLED', 'Baterai Health 100%', 'Face ID Repair', 'IC Power Reballing', 'Water Damage'], 4), rating: 4.6 + rnd() * 0.4, totalReview: int(12, 70), isAvailable: chance(0.8), createdAt: now, updatedAt: now })
    ;[['Ganti LCD', 'SERVIS_LENGKAP', 450000], ['Ganti Baterai', 'SERVIS_LENGKAP', 300000], ['Cek & Bongkar', 'CEK_BONGKAR', 100000], ['Konsultasi Kerusakan', 'KONSULTASI', 50000]].forEach(([name, category, price], k) =>
      svcs.push({ id: `sd_svc_${i + 1}_${k}`, technicianId: `sd_tech_${i + 1}`, name, description: `${name} oleh teknisi bersertifikat`, category, price, minPrice: price * 0.8, maxPrice: price * 2, duration: 60, isActive: true, createdAt: now, updatedAt: now }))
  }
  await insert('user', techUsers)
  const validTUsers = new Set((await prisma.user.findMany({ where: { id: { in: techUsers.map((u) => u.id) } }, select: { id: true } })).map((u) => u.id))
  const validTechs = techs.filter((t) => validTUsers.has(t.userId))
  const validTechIds = new Set(validTechs.map((t) => t.id))
  await insert('technician', validTechs)
  await insert('service', svcs.filter((s) => validTechIds.has(s.technicianId)))

  // pendaftar toko baru (menunggu aktivasi)
  const apps = [], appUsers = []
  for (let i = 0; i < 5; i++) {
    const c = CITIES[(i * 4 + 2) % CITIES.length]
    const uid = `sd_app_u_${i + 1}`
    appUsers.push({ id: uid, name: `${pick(FIRST_M)} ${pick(LAST)}`, email: `calon.toko.${i + 1}@mail-seed.id`, phone: `0813${String(40000000 + i * 77).slice(0, 8)}`, password: hash.customer, role: 'STORE_ADMIN', mitraStatus: i < 3 ? 'PENDING' : 'NEEDS_STORE_DATA', isActive: false, city: c.city, createdAt: daysAgo(int(1, 10)), updatedAt: now })
    if (i < 3) apps.push({ id: `sd_app_${i + 1}`, userId: uid, storeName: `Gadget Zone ${c.city}`, companyName: `CV Zona Digital ${c.city}`, taxId: `0${int(1, 9)}.${int(100, 999)}.${int(100, 999)}.${int(0, 9)}-${int(100, 999)}.000`, address: `${pick(STREETS)} No. ${int(1, 80)}`, city: c.city, province: c.province, postalCode: c.zip, phone: `0813${int(1000000, 9999999)}`, bankName: 'BCA', accountNumber: String(int(1000000000, 9999999999)), accountName: `CV ZONA DIGITAL ${c.city.toUpperCase()}`, submittedAt: daysAgo(int(1, 8)), updatedAt: now })
  }
  await insert('user', appUsers)
  const validAUsers = new Set((await prisma.user.findMany({ where: { id: { in: appUsers.map((u) => u.id) } }, select: { id: true } })).map((u) => u.id))
  await insert('storeApplication', apps.filter((a) => validAUsers.has(a.userId)))
}
