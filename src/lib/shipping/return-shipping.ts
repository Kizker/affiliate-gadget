import {
  calculateShippingOptions,
  ShippingItem,
  ShippingLocation,
} from './shipping-engine'

/**
 * Menghitung ongkos kirim retur / pengiriman unit pengganti menggunakan engine Biteship
 * (Gojek Instant / JNE REG / JNE YES).
 * Biaya ini TIDAK dibebankan ke pembeli melainkan dipotong dari dana Escrow / toko cabang.
 */
export async function calculateBiteshipReturnShippingCost(params: {
  origin: ShippingLocation
  destination: ShippingLocation
  items: ShippingItem[]
  courierCode: 'GOJEK' | 'JNE'
  courierService: string
}): Promise<number> {
  try {
    const safeItems: ShippingItem[] =
      params.items && params.items.length > 0
        ? params.items.map((it) => ({
            name: it.name || 'Unit Gadget Retur',
            weightGram:
              typeof it.weightGram === 'number' && it.weightGram > 0
                ? it.weightGram
                : 500,
            quantity: it.quantity && it.quantity > 0 ? it.quantity : 1,
            price: it.price || 5_000_000,
          }))
        : [
            {
              name: 'Unit Gadget Retur',
              weightGram: 500,
              quantity: 1,
              price: 5_000_000,
            },
          ]

    const result = await calculateShippingOptions(
      params.origin,
      params.destination,
      safeItems
    )

    const targetCode = params.courierCode.toUpperCase()
    const targetService = (params.courierService || '').toUpperCase()

    const exactMatch = result.options.find(
      (o) =>
        o.available &&
        o.courierCode === targetCode &&
        (!targetService || o.courierService.toUpperCase() === targetService)
    )
    if (exactMatch && exactMatch.cost > 0) {
      return Math.round(exactMatch.cost)
    }

    const courierMatch = result.options.find(
      (o) => o.available && o.courierCode === targetCode
    )
    if (courierMatch && courierMatch.cost > 0) {
      return Math.round(courierMatch.cost)
    }

    const anyAvailable = result.options.find((o) => o.available && o.cost > 0)
    if (anyAvailable) {
      return Math.round(anyAvailable.cost)
    }
  } catch (err) {
    console.warn('[ReturnShipping] Fallback rate used:', err)
  }

  return params.courierCode === 'GOJEK' ? 20_000 : 12_000
}

/**
 * Mengambil total biaya ongkir retur (kirim balik + kirim pengganti bila ada)
 * dari sebuah tiket ReturnRequest dengan fallback aman untuk tiket lama sebelum kolom disimpan.
 */
export function resolveReturnShippingCosts(
  ret: {
    status?: string | null
    type?: string | null
    returnTrackingNumber?: string | null
    returnShippingCost?: number | null
    replacementShippingCost?: number | null
  },
  orderShippingCost?: number | null
): {
  returnShippingCost: number
  replacementShippingCost: number
  totalShippingCost: number
} {
  const storedReturn = Math.max(0, Number(ret.returnShippingCost) || 0)
  const storedReplacement = Math.max(
    0,
    Number(ret.replacementShippingCost) || 0
  )

  if (storedReturn > 0 || storedReplacement > 0) {
    return {
      returnShippingCost: storedReturn,
      replacementShippingCost: storedReplacement,
      totalShippingCost: storedReturn + storedReplacement,
    }
  }

  // Fallback untuk tiket retur lama yang sudah terbit resi AWB-nya sebelum kolom disimpan
  const isShippedReturn =
    Boolean(ret.returnTrackingNumber) &&
    ['APPROVED', 'IN_REVIEW', 'COMPLETED'].includes(String(ret.status || ''))

  if (isShippedReturn && Number(orderShippingCost) > 0) {
    const fallbackLegCost = Math.round(Number(orderShippingCost))
    const isReplacementDone =
      ret.type === 'REPLACEMENT' && ret.status === 'COMPLETED'
    return {
      returnShippingCost: fallbackLegCost,
      replacementShippingCost: isReplacementDone ? fallbackLegCost : 0,
      totalShippingCost: isReplacementDone
        ? fallbackLegCost * 2
        : fallbackLegCost,
    }
  }

  return {
    returnShippingCost: 0,
    replacementShippingCost: 0,
    totalShippingCost: 0,
  }
}
