import { NextResponse } from 'next/server'
import { getSmscodeCountries, getSmscodeProducts, getSmscodeServices, isSmscodeProvider, openProviderConfig, resolveOtpProviderConfig, safeProviderErrorMessage } from '@/lib/nokos/provider'
import { ensureSettings, getSession } from '@/lib/nokos/server'

export const dynamic = 'force-dynamic'
export const maxDuration = 90

// === TAMBAHAN 1: KOTAK CACHE 30 DETIK ===
const cache = new Map<string, { data: any, waktu: number }>()
const CACHE_TTL = 30000

export async function GET(request: Request) {
  const session = await getSession()
  if (!session?.user) return NextResponse.json({ error: 'Silakan masuk kembali.' }, { status: 401 })

  // === TAMBAHAN 2: CEK CACHE DULU SEBELUM KE NEON / SMSCODE ===
  const url = new URL(request.url)
  const cacheKey = url.searchParams.toString() || 'all'
  const refreshProductsAwal = url.searchParams.get('refresh') === '1'

  if (!refreshProductsAwal) {
    const cached = cache.get(cacheKey)
    if (cached && Date.now() - cached.waktu < CACHE_TTL) {
      return NextResponse.json(cached.data)
    }
  }

  let apiKey = ''
  try {
    const settings = await ensureSettings()
    const config = resolveOtpProviderConfig(openProviderConfig(settings.providerConfig).otp)
    apiKey = config.apiKey
    if (!isSmscodeProvider(config) || !config.apiKey) {
      return NextResponse.json({ error: 'Katalog layanan belum tersedia.' }, { status: 503 })
    }

    const params = new URL(request.url).searchParams
    const countryId = params.get('countryId') ?? ''
    const serviceId = params.get('serviceId') ?? ''
    const refreshProducts = params.get('refresh') === '1'
    const countries = await getSmscodeCountries(config)
    let services: Awaited<ReturnType<typeof getSmscodeServices>> = []
    let products: Awaited<ReturnType<typeof getSmscodeProducts>> = []
    let productsError: string | undefined

    if (countryId) {
      if (!/^[a-z]{2,3}$/i.test(countryId)) return NextResponse.json({ error: 'Kode negara tidak valid.' }, { status: 400 })
      const country = countries.find((item) => item.id === countryId.toLowerCase())
      if (!country) return NextResponse.json({ error: 'Negara tidak tersedia di katalog.' }, { status: 404 })
      services = await getSmscodeServices(config, country.code, country)
      if (serviceId) {
        if (!/^[a-z0-9_-]{1,64}$/i.test(serviceId)) return NextResponse.json({ error: 'Kode layanan tidak valid.' }, { status: 400 })
        const service = services.find((item) => item.id === serviceId.toLowerCase())
        if (service) {
          try {
            products = await getSmscodeProducts(config, country.code, service.id, { country, service }, { forceRefresh: refreshProducts })
          } catch (error) {
            productsError = 'Harga dan stok belum dapat dimuat. Daftar layanan tetap tersedia; coba lagi sebentar lagi.'
            console.error('[v0] Nokos product catalog request failed:', safeProviderErrorMessage(error, apiKey))
          }
        }
      }
    }

    const hasil = {
      countries: countries.map(({ providerId: _providerId, ...country }) => country),
      services: services.map(({ providerId: _providerId, ...service }) => service),
      products: products.map((product) => ({
        ...product,
        salePrice: Math.ceil(product.price * (100 + settings.feePercent) / 100),
      })),
      productsError,
      feePercent: settings.feePercent,
      currency: 'IDR',
    }

    // === TAMBAHAN 3: SIMPEN HASIL BUAT 1700 ORANG BERIKUTNYA ===
    if (!refreshProducts) {
      cache.set(cacheKey, { data: hasil, waktu: Date.now() })
    }

    return NextResponse.json(hasil)
  } catch (error) {
    const detail = safeProviderErrorMessage(error, apiKey)
    console.error('[v0] Nokos catalog request failed:', detail)
    return NextResponse.json({ error: 'Katalog layanan belum dapat dimuat.' }, { status: 502 })
  }
}
