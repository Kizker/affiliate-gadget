import { prisma, insert, ctx, hash, int, pick, chance, sample, rnd, daysAgo, slug, round1000 } from './lib.mjs'
import { IMG, STORES, CITIES, CATALOG, COLORS } from './data.mjs'

const D = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']
const BANKS = ['Bank Mandiri', 'BCA', 'BRI', 'BNI']

export async function core() {
  console.log('1) Platform, grup, toko, admin toko')
  const now = new Date()
  const platform = [
    ['sd_u_superadmin', 'superadmin@affiliategadget.com', 'Super Admin', 'SUPER_ADMIN'],
    ['sd_u_admin', 'admin@affiliategadget.com', 'Admin Operasional Platform', 'ADMIN'],
    ['sd_u_finance', 'finance@affiliategadget.com', 'Nadia Kusuma (Finance)', 'FINANCE_ADMIN'],
    ['sd_u_editor', 'editor@affiliategadget.com', 'Citra Lestari (Editor)', 'CONTENT_EDITOR'],
    ['sd_u_as1', 'aftersales.jawa@affiliategadget.com', 'Budi Santoso', 'AFTER_SALES'],
    ['sd_u_as2', 'aftersales.sumatera@affiliategadget.com', 'Rina Siregar', 'AFTER_SALES'],
    ['sd_u_as3', 'aftersales.timur@affiliategadget.com', 'Hendra Wijaya', 'AFTER_SALES'],
  ]
  let ph = 81199000
  await insert(
    'user',
    platform.map(([id, email, name, role], i) => ({
      id, email, name, role, password: hash.admin, phone: `0811${ph + i}`, isActive: true, emailVerified: now,
      image: IMG.avatar[i], createdAt: daysAgo(400 - i), updatedAt: now,
    }))
  )
  const platformUsers = await prisma.user.findMany({ where: { email: { in: platform.map((p) => p[1]) } } })
  ctx.superAdmin = platformUsers.find((u) => u.role === 'SUPER_ADMIN') || (await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } }))
  ctx.platformUsers = platformUsers
  const asUsers = platformUsers.filter((u) => u.role === 'AFTER_SALES')

  const groupDefs = [
    ['Grup Jawa & Bali', 'Toko wilayah Jawa dan Bali', asUsers[0], ['roxy', 'sby', 'bdg', 'jog', 'smg', 'mlg', 'dps']],
    ['Grup Sumatera & Kalimantan', 'Toko wilayah Sumatera dan Kalimantan', asUsers[1] || asUsers[0], ['mdn', 'plg', 'pku', 'pnk']],
    ['Grup Sulawesi', 'Toko wilayah Sulawesi', asUsers[2] || asUsers[0], ['mks']],
  ]
  await insert('storeGroup', groupDefs.map((g, i) => ({ id: `sd_grp_${i + 1}`, name: g[0], description: g[1], afterSalesUserId: g[2]?.id || null, createdAt: now, updatedAt: now })))
  const groupOf = {}
  groupDefs.forEach((g, i) => g[3].forEach((k) => (groupOf[k] = `sd_grp_${i + 1}`)))

  const stores = []
  const storeRows = STORES.map((s, i) => {
    const c = CITIES[s.ci]
    const id = `sd_store_${s.key}`
    const imgs = [...IMG.storeBanner, ...IMG.localBanner]
    const row = {
      id, name: s.name, slug: slug(s.name.replace('Affiliate Gadget - ', '')), companyName: s.company,
      taxId: `0${int(1, 9)}.${int(100, 999)}.${int(100, 999)}.${int(0, 9)}-${int(100, 999)}.000`,
      tagline: pick(['Pusat Gadget Second Bergaransi 30 Hari', 'Smartphone Second Like New Resmi', 'Toko Gadget Terpercaya Fullset Original', 'Unit Teruji, IMEI Aman, Garansi Toko']),
      description: `Toko resmi Affiliate Gadget di ${c.city}. Semua unit second lolos uji teknisi, bergaransi 30 hari tukar unit, dan dikirim dengan asuransi pengiriman JNE/Gojek.`,
      logo: IMG.avatar[(i * 3) % IMG.avatar.length],
      banner: imgs[i % imgs.length], heroImage: imgs[(i + 2) % imgs.length], heroMobileImage: imgs[(i + 4) % imgs.length], secondaryBanner: imgs[(i + 6) % imgs.length],
      address: s.addr, city: c.city, province: c.province, postalCode: c.zip,
      latitude: c.lat + (rnd() - 0.5) * 0.02, longitude: c.lng + (rnd() - 0.5) * 0.02,
      phone: `0${int(21, 31)}${int(5000000, 8999999)}`, whatsapp: `62811${int(1000000, 9999999)}`, email: `${s.key}@affiliategadget.com`,
      isOwnerStore: Boolean(s.owner), commissionRate: pick([1.0, 1.5, 2.0, 2.5, 3.0]), isPkp: i % 3 !== 2, vatRate: 11, taxType: 'INCLUSIVE',
      kppName: `KPP Pratama ${c.city}`, rating: 4.5 + rnd() * 0.5, isActive: true, groupId: groupOf[s.key],
      createdAt: daysAgo(380 - i * 12), updatedAt: now,
    }
    stores.push({ ...row, key: s.key, weight: s.weight, region: c.region, ci: s.ci, ci_city: c })
    return row
  })
  await insert('store', storeRows)
  const dbStores = await prisma.store.findMany({ where: { slug: { in: storeRows.map((s) => s.slug) } } })
  const storeBySlug = new Map(dbStores.map((s) => [s.slug, s]))
  for (const s of stores) {
    const dbSt = storeBySlug.get(s.slug)
    if (dbSt) s.id = dbSt.id
  }
  ctx.stores = stores.filter((s) => storeBySlug.has(s.slug))

  await insert('storeBankAccount', ctx.stores.map((s, i) => ({ id: `sd_sba_${s.key}`, storeId: s.id, bankName: BANKS[i % 4], accountNumber: String(int(1000000000, 9999999999)), accountName: s.companyName.toUpperCase(), isPrimary: true, createdAt: now, updatedAt: now })))
  await insert('storeSchedule', ctx.stores.flatMap((s) => D.map((d, j) => ({ id: `sd_sch_${s.key}_${j}`, storeId: s.id, day: d, openTime: '10:00', closeTime: j >= 5 ? '21:30' : '21:00', isClosed: false, createdAt: now, updatedAt: now }))))

  // admin toko + sales
  let phn = 82199000
  const staff = []
  ctx.stores.forEach((s, i) => {
    staff.push({ id: `sd_u_adm_${s.key}`, email: `admin.${s.key}@affiliategadget.com`, name: `Admin ${s.ci_city.city}`, role: 'STORE_ADMIN', storeId: s.id })
    if (i < 8) staff.push({ id: `sd_u_sls_${s.key}`, email: `sales.${s.key}@affiliategadget.com`, name: `Sales ${s.ci_city.city}`, role: 'STORE_SALES', storeId: s.id })
  })
  await insert('user', staff.map((u, i) => ({ ...u, password: hash.admin, phone: `0822${phn + i}`, city: ctx.stores.find((s) => s.id === u.storeId).city, isActive: true, emailVerified: now, mitraStatus: u.role === 'STORE_ADMIN' ? 'APPROVED' : null, image: IMG.avatar[(i + 5) % IMG.avatar.length], createdAt: daysAgo(370 - i), updatedAt: now })))
  const adminRows = await prisma.user.findMany({ where: { email: { in: staff.map((u) => u.email) } } })
  const byEmail = new Map(adminRows.map((u) => [u.email, u]))
  ctx.stores.forEach((s) => {
    s.admin = byEmail.get(`admin.${s.key}@affiliategadget.com`) || ctx.superAdmin
    s.sales = byEmail.get(`sales.${s.key}@affiliategadget.com`) || s.admin
  })

  await insert('adminChatRoom', []) // placeholder agar urutan jelas
  await insert('bankAccount', (await prisma.bankAccount.count()) === 0 ? [
    ['SPAREPART', 'BCA', '8830192831', 'PT GADGET JAYA SENTOSA'], ['SPAREPART', 'MANDIRI', '1370019283741', 'PT GADGET JAYA SENTOSA'],
    ['JASA', 'BCA', '8830999123', 'PT GADGET JAYA SENTOSA - SERVIS'], ['SEWA', 'BRI', '034101000998877', 'PT GADGET JAYA SENTOSA - RENTAL'],
  ].map(([category, bankName, accountNumber, accountName], i) => ({ id: `sd_ba_${i}`, category, bankName, accountNumber, accountName, createdAt: now, updatedAt: now })) : [])
}

export async function products() {
  console.log('2) Produk, varian, etalase')
  const now = new Date()
  const prods = [], vars = [], etas = [], etaItems = []
  let pn = 0
  for (const s of ctx.stores) {
    const count = Math.min(CATALOG.length, 10 + s.weight * 3 + int(0, 4))
    for (const m of sample(CATALOG, count)) {
      pn++
      const pid = `sd_p_${pn}`
      const pool = IMG[m.pool]
      const images = sample(pool, Math.min(3, pool.length))
      const cond = pick(['LIKE_NEW', 'LIKE_NEW', 'SECOND_MULUS', 'GRADE_A'])
      const factor = (cond === 'LIKE_NEW' ? 1 : cond === 'SECOND_MULUS' ? 0.93 : 0.88) * (0.94 + rnd() * 0.12)
      const colors = COLORS[m.brand] || COLORS.default
      const step = m.price > 8000000 ? 50000 : 10000
      const list = []
      m.caps.forEach(([ram, storage], ci) => {
        sample(colors, int(1, 3)).forEach((color) => {
          const price = Math.round((m.price * factor * (1 + ci * 0.1)) / step) * step
          list.push({
            id: `sd_v_${pid.slice(5)}_${list.length}`, productId: pid,
            name: [ram !== '-' ? ram : null, storage !== '-' ? storage : null, color].filter(Boolean).join(' / '),
            ram: ram === '-' ? null : ram, storage: storage === '-' ? null : storage, color, image: pick(images), price,
            costPrice: Math.round((price * 0.84) / 1000) * 1000, originalPrice: Math.round((price * 1.17) / step) * step,
            stock: chance(0.1) ? 0 : int(1, 12), sku: `${slug(m.model).toUpperCase().slice(0, 10)}-${(storage || 'X').replace('GB', '')}-${color.slice(0, 2).toUpperCase()}`,
            createdAt: now, updatedAt: now,
          })
        })
      })
      const min = Math.min(...list.map((v) => v.price))
      const promoted = chance(0.1)
      const name = `${m.model} ${list[0].storage || ''} ${cond === 'LIKE_NEW' ? 'Like New' : cond === 'GRADE_A' ? 'Grade A' : 'Second Mulus'}`.replace(/\s+/g, ' ').trim()
      prods.push({
        id: pid, storeId: s.id, name, description: `${m.brand} ${m.model} second kondisi ${cond.replace('_', ' ').toLowerCase()}, lolos uji 30 titik teknisi, IMEI aman, bonus charger, antigores, dan softcase. Garansi toko 30 hari tukar unit.`,
        category: m.category, brand: m.brand, model: m.model, condition: cond, price: min, costPrice: Math.round((min * 0.84) / 1000) * 1000,
        originalPrice: Math.round((min * 1.17) / step) * step, stock: list.reduce((a, v) => a + v.stock, 0), weightGram: m.category === 'Laptop' ? 1800 : m.category === 'Tablet' ? 600 : m.category === 'Smartphone' ? 500 : 250,
        images, specs: { Chipset: m.chip, Layar: m.display, Baterai: m.battery, Kamera: m.camera }, warrantyDays: 30, isPromoted: promoted, promotionPriority: promoted ? int(1, 10) : 0,
        rating: 5, totalReview: 0, isActive: true, createdAt: daysAgo(int(5, 300)), updatedAt: now,
      })
      vars.push(...list)
      const eid = `sd_eta_${pn}`
      etas.push({ id: eid, storeId: s.id, name, description: `${m.brand} ${m.model}`, brand: m.brand, category: m.category, coverProductId: pid, customTitle: name, priceMode: 'LOWEST', customPrice: min, customOriginalPrice: Math.round((min * 1.17) / step) * step, isActive: true, isPromoted: promoted, promotionPriority: promoted ? int(1, 10) : 0, createdAt: now, updatedAt: now })
      etaItems.push({ id: `sd_eti_${pn}`, etalaseId: eid, productId: pid, label: name, sortOrder: 0, createdAt: now })
      s.products = s.products || []
      s.products.push({ id: pid, name, brand: m.brand, category: m.category, images, cost: 0, variants: list, price: min })
    }
  }
  await insert('product', prods)
  await insert('productVariant', vars)
  await insert('etalase', etas)
  await insert('etalaseProduct', etaItems)
  ctx.allProducts = ctx.stores.flatMap((s) => s.products.map((p) => ({ ...p, storeId: s.id })))
}
