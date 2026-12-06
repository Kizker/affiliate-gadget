export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return

  // Pemanasan cache katalog /gadget saat server start agar request pertama tidak cold (TTFB rendah)
  setTimeout(async () => {
    try {
      const { getGadgetCatalogInitialData } =
        await import('@/lib/gadget-catalog-data')
      await getGadgetCatalogInitialData(12)
    } catch {
      // Pemanasan bersifat best-effort
    }
  }, 2000)
}
