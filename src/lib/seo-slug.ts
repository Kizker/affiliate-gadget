/**
 * Unified SEO Slug Engine for Affiliate Gadget
 *
 * Menghasilkan URL bersih, deskriptif, kaya keyword, deterministik, dan bebas tabrakan
 * untuk Etalase/Produk (/gadget/[slug]), Toko (/toko/[slug]), dan Mitra Servis (/rekomendasi/[slug]).
 */

const STORE_BRAND_PREFIX_RE =
  /^(?:affiliate\s*gadget|affiliategadget)\s*(?:store)?\s*[-–—:|]*\s*/i

/**
 * Mengubah teks mentah menjadi slug URL SEO-friendly (lowercase, ASCII, dipisah tanda hubung).
 */
export function slugifySeo(input: string, maxLength = 88): string {
  if (!input) return ''

  const normalized = String(input)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' ')
    .replace(/[|/\\+]+/g, ' ')
    .replace(/['’"`]+/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')

  if (!normalized) return ''
  if (normalized.length <= maxLength) return normalized

  const sliced = normalized.slice(0, maxLength)
  const lastDash = sliced.lastIndexOf('-')
  return (lastDash > 24 ? sliced.slice(0, lastDash) : sliced).replace(
    /-+$/g,
    ''
  )
}

/**
 * Membersihkan prefix brand "Affiliate Gadget -" dari nama cabang toko
 * agar slug cabang ringkas dan kuat untuk SEO lokal (contoh: "malang-town-square").
 */
export function cleanStoreBranchName(storeName?: string | null): string {
  if (!storeName) return ''
  return String(storeName).replace(STORE_BRAND_PREFIX_RE, '').trim()
}

export interface EtalaseSlugSource {
  id: string
  name: string
  customTitle?: string | null
  storeName?: string | null
  storeCity?: string | null
  createdAt?: string | Date | null
}

export interface SlugIndex {
  idToSlug: Map<string, string>
  slugToId: Map<string, string>
}

/**
 * Membuat peta slug unik dan deterministik untuk seluruh Etalase/Produk.
 * - Jika nama etalase unik -> langsung memakai slug nama etalase (mis. "iphone-14-pro-max-256gb-like-new").
 * - Jika ada nama etalase yang sama persis -> otomatis diimprovisasi dengan nama cabang/kota
 *   (mis. "iphone-14-pro-max-256gb-like-new-malang-town-square") untuk SEO lokal yang lebih kuat.
 * - Jika masih bentrok di toko yang sama -> ditambah akhiran angka berurutan (-2, -3, dst).
 */
export function buildEtalaseSlugIndex(rows: EtalaseSlugSource[]): SlugIndex {
  const idToSlug = new Map<string, string>()
  const slugToId = new Map<string, string>()

  // Urutan deterministik (createdAt ASC, lalu id ASC) agar slug tidak berubah saat produk baru ditambahkan
  const sorted = [...rows].sort((a, b) => {
    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0
    if (tA !== tB) return tA - tB
    return String(a.id).localeCompare(String(b.id))
  })

  // Hitung frekuensi base slug untuk mendeteksi nama etalase yang kembar
  const baseCounts = new Map<string, number>()
  const baseById = new Map<string, string>()
  for (const row of sorted) {
    const title = (row.customTitle || row.name || '').trim()
    const base = slugifySeo(title) || slugifySeo(row.id) || 'gadget'
    baseById.set(row.id, base)
    baseCounts.set(base, (baseCounts.get(base) || 0) + 1)
  }

  for (const row of sorted) {
    const base = baseById.get(row.id) || 'gadget'
    const hasDuplicateName = (baseCounts.get(base) || 0) > 1

    let candidate = base
    if (hasDuplicateName) {
      const branch = slugifySeo(cleanStoreBranchName(row.storeName), 36)
      const city = slugifySeo(row.storeCity || '', 28)
      const disambiguator = branch || city
      if (disambiguator && !base.includes(disambiguator)) {
        candidate = `${base}-${disambiguator}`
      }
    }

    let finalSlug = candidate
    let suffix = 2
    while (slugToId.has(finalSlug)) {
      finalSlug = `${candidate}-${suffix}`
      suffix += 1
    }

    idToSlug.set(row.id, finalSlug)
    slugToId.set(finalSlug, row.id)
  }

  return { idToSlug, slugToId }
}

export interface MitraSlugSource {
  id: string
  businessName: string
  city?: string | null
  createdAt?: string | Date | null
}

/**
 * Membuat peta slug SEO unik dan deterministik untuk seluruh Mitra Servis (/rekomendasi/[slug]).
 * Contoh: "Ahli Ponsel Pontianak" -> "ahli-ponsel-pontianak"
 * Contoh: "Dokter LCD" di "Bekasi" -> "dokter-lcd-bekasi"
 */
export function buildMitraSlugIndex(mitras: MitraSlugSource[]): SlugIndex {
  const idToSlug = new Map<string, string>()
  const slugToId = new Map<string, string>()

  const sorted = [...mitras].sort((a, b) => {
    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0
    if (tA !== tB) return tA - tB
    return String(a.id).localeCompare(String(b.id))
  })

  for (const mitra of sorted) {
    const nameSlug = slugifySeo(mitra.businessName, 64) || 'servis-hp'
    const citySlug = slugifySeo(mitra.city || '', 28)

    // Sertakan nama kota jika belum tercantum di nama bengkel agar kuat di pencarian lokal Google
    const base =
      citySlug && !nameSlug.includes(citySlug)
        ? `${nameSlug}-${citySlug}`
        : nameSlug

    let finalSlug = base
    let suffix = 2
    while (slugToId.has(finalSlug)) {
      finalSlug = `${base}-${suffix}`
      suffix += 1
    }

    idToSlug.set(mitra.id, finalSlug)
    slugToId.set(finalSlug, mitra.id)
  }

  return { idToSlug, slugToId }
}

/**
 * Membangun slug SEO bersih untuk toko fisik (/toko/[slug]).
 * Mempertahankan slug existing jika sudah human-readable.
 */
export function buildStoreSlug(store: {
  slug?: string | null
  name?: string | null
  city?: string | null
  id?: string | null
}): string {
  const existing = String(store.slug || '').trim()
  if (existing && !/^(?:cm[a-z0-9]{18,}|sd_|store_)/i.test(existing)) {
    return slugifySeo(existing, 72) || existing
  }
  const branch = cleanStoreBranchName(store.name)
  const nameSlug = slugifySeo(branch || store.name || '', 56)
  const citySlug = slugifySeo(store.city || '', 28)
  if (nameSlug && citySlug && !nameSlug.includes(citySlug)) {
    return `${nameSlug}-${citySlug}`
  }
  return nameSlug || citySlug || String(store.id || 'toko')
}

export function getGadgetHref(
  item: { slug?: string | null; id?: string | null; etalaseId?: string | null },
  query?: string
): string {
  const segment = item.slug || item.etalaseId || item.id || ''
  if (!segment) return '/gadget'
  return `/gadget/${encodeURIComponent(segment)}${query || ''}`
}

export function getMitraHref(mitra: {
  slug?: string | null
  id: string
}): string {
  const segment = mitra.slug || mitra.id
  return `/rekomendasi/${encodeURIComponent(segment)}`
}

export function getStoreHref(store: {
  slug?: string | null
  id?: string | null
}): string {
  const segment = store.slug || store.id || ''
  if (!segment) return '/toko'
  return `/toko/${encodeURIComponent(segment)}`
}
