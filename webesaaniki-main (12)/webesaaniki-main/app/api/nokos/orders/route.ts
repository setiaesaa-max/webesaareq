import { and, eq, gte, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/nokos/db'
import { nokosOrders, nokosTransactions, nokosWallets } from '@/lib/nokos/schema'
import { COUNTRY_BY_ID, SERVICE_BY_ID, quotePrice } from '@/lib/nokos/catalog'
import { allocateOtpNumber, isSmscodeProvider, openProviderConfig, resolveOtpProviderConfig, resolveSmscodeOffer, safeProviderErrorMessage } from '@/lib/nokos/provider'
import { ensureSettings, ensureWallet, getSession, makeId } from '@/lib/nokos/server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const session = await getSession()
  if (!session?.user) return NextResponse.json({ error: 'Silakan masuk kembali.' }, { status: 401 })
  const params = new URL(request.url).searchParams
  const countryId = params.get('countryId') ?? ''
  const serviceId = params.get('serviceId') ?? ''

  try {
    const settings = await ensureSettings()
    const config = resolveOtpProviderConfig(openProviderConfig(settings.providerConfig).otp)
    if (!config.apiKey || !config.baseUrl) return NextResponse.json({ error: 'Provider OTP belum diatur admin.' }, { status: 503 })
    if (isSmscodeProvider(config)) {
      const countryCode = countryId.toUpperCase()
      if (!/^[A-Z]{2,3}$/.test(countryCode) || !/^[a-z0-9_-]{1,64}$/i.test(serviceId)) {
        return NextResponse.json({ error: 'Negara atau layanan tidak valid.' }, { status: 400 })
      }
      const selectedProductId = params.get('productId') ?? undefined
      const offer = await resolveSmscodeOffer(config, {
        countryCode, serviceId, feePercent: settings.feePercent, providerProductId: selectedProductId,
      })
      return NextResponse.json({
        cost: offer.supplierCost, price: offer.salePrice, currency: 'IDR', providerProductId: offer.providerProductId,
      })
    }
    const country = COUNTRY_BY_ID[countryId]
    if (!country || !SERVICE_BY_ID[serviceId]) return NextResponse.json({ error: 'Negara atau layanan tidak tersedia.' }, { status: 400 })
    const quote = quotePrice(countryId, serviceId, settings.feePercent)
    return quote ? NextResponse.json(quote) : NextResponse.json({ error: 'Harga layanan belum tersedia.' }, { status: 404 })
  } catch (error) {
    const message = 'Harga layanan belum dapat dimuat.'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}

export async function POST(request: Request) {
  const session = await getSession()
  if (!session?.user) return NextResponse.json({ error: 'Silakan masuk kembali.' }, { status: 401 })
  const userId = session.user.id

  try {
    const body = await request.json() as { countryId?: unknown; serviceId?: unknown; productId?: unknown }
    const countryId = typeof body.countryId === 'string' ? body.countryId : ''
    const serviceId = typeof body.serviceId === 'string' ? body.serviceId : ''
    const productId = typeof body.productId === 'string' ? body.productId : undefined

    const settings = await ensureSettings()
    const config = resolveOtpProviderConfig(openProviderConfig(settings.providerConfig).otp)
    if (!config.apiKey || !config.baseUrl) return NextResponse.json({ error: 'Provider OTP belum diatur admin.' }, { status: 503 })
    const smsCode = isSmscodeProvider(config)
    const country = smsCode ? { code: countryId.toUpperCase(), name: countryId.toUpperCase() } : COUNTRY_BY_ID[countryId]
    const service = smsCode ? { id: serviceId, name: serviceId } : SERVICE_BY_ID[serviceId]
    if (!country || !service) return NextResponse.json({ error: 'Negara atau layanan tidak tersedia.' }, { status: 400 })
    let smsCodeOffer: Awaited<ReturnType<typeof resolveSmscodeOffer>> | null = null
    if (smsCode) {
      try {
        smsCodeOffer = await resolveSmscodeOffer(config, {
          countryCode: country.code,
          serviceId,
          feePercent: settings.feePercent,
          providerProductId: productId,
        })
      } catch (error) {
        const detail = safeProviderErrorMessage(error, config.apiKey).slice(0, 180)
        const isCatalogError = /^(?:SMSCode\b|Waktu tunggu SMSCode|Tidak dapat menghubungi SMSCode|Base URL harus menggunakan API SMSCode|Tier harga|Stok )|(?:Negara|Layanan) .+ SMSCode/i.test(detail)
        if (!isCatalogError) throw error
        const cacheNeedsRefresh = /Snapshot katalog .+ belum tersimpan/i.test(detail)
        const offerUnavailable = cacheNeedsRefresh || /^(?:Tier harga|Stok |Negara .* tidak tersedia|Layanan .* tidak tersedia)/i.test(detail)
        const message = cacheNeedsRefresh
          ? `Katalog belum siap untuk pilihan ini: ${detail}`
          : offerUnavailable
            ? `Stok atau tier harga berubah: ${detail} Katalog akan diperbarui.`
            : `SMSCode gagal memverifikasi stok/harga live: ${detail}`
        return NextResponse.json({ error: message }, { status: offerUnavailable ? 409 : 502 })
      }
    }
    const displayCountry = smsCodeOffer?.countryName ?? country.name
    const displayService = smsCodeOffer?.serviceName ?? service.name
    const quote = smsCodeOffer
      ? { cost: smsCodeOffer.supplierCost, price: smsCodeOffer.salePrice }
      : quotePrice(countryId, serviceId, settings.feePercent)
    if (!quote) return NextResponse.json({ error: 'Harga layanan belum tersedia.' }, { status: 400 })
    await ensureWallet(userId)
    const localId = makeId('ord')

    const reserved = await db.transaction(async (tx) => {
      const wallet = await tx.update(nokosWallets)
        .set({ balance: sql`${nokosWallets.balance} - ${quote.price}`, updatedAt: new Date() })
        .where(and(eq(nokosWallets.userId, userId), gte(nokosWallets.balance, quote.price)))
        .returning({ balance: nokosWallets.balance })
      if (!wallet.length) return false
      await tx.insert(nokosTransactions).values({
        id: makeId('trx'), userId, orderId: localId, type: 'purchase',
        amount: -quote.price, note: `Pembelian nomor ${displayService} (${displayCountry})`,
      })
      return true
    })
    if (!reserved) return NextResponse.json({ error: 'Saldo tidak mencukupi. Isi saldo dengan QR terlebih dahulu.' }, { status: 402 })

    try {
      const allocated = await allocateOtpNumber(config, {
        reference: localId,
        countryCode: country.code,
        serviceId,
        expiryMinutes: settings.otpExpiryMinutes,
        providerProductId: smsCodeOffer?.providerProductId,
        expectedCost: smsCodeOffer?.supplierCost,
      })
      const providerExpiry = allocated.expiresAt ? new Date(allocated.expiresAt) : null
      const expiresAt = providerExpiry && !Number.isNaN(providerExpiry.getTime()) && providerExpiry > new Date()
        ? providerExpiry
        : new Date(Date.now() + settings.otpExpiryMinutes * 60_000)

      // FIX: Kalau insert order gagal, saldo dibalikin lagi, jangan sampai hilang
      try {
        await db.insert(nokosOrders).values({
          id: localId,
          userId,
          providerOrderId: allocated.providerOrderId,
          phoneNumber: allocated.phoneNumber,
          countryCode: country.code,
          countryName: smsCodeOffer?.countryName ?? country.name,
          serviceId,
          serviceName: smsCodeOffer?.serviceName ?? service.name,
          status: 'active',
          otp: allocated.otp,
          cost: allocated.cost ?? quote.cost,
          price: quote.price,
          expiresAt,
          lastRequestedAt: new Date(),
          requestCount: 1,
        })
      } catch (insertError) {
        await db.transaction(async (tx) => {
          await tx.update(nokosWallets).set({ balance: sql`${nokosWallets.balance} + ${quote.price}`, updatedAt: new Date() }).where(eq(nokosWallets.userId, userId))
          await tx.insert(nokosTransactions).values({
            id: makeId('trx'), userId, orderId: localId, type: 'refund',
            amount: quote.price, note: `Pengembalian dana gagal simpan order ${displayService} (${displayCountry})`,
          })
        })
        throw insertError
      }

      return NextResponse.json({ orderId: localId, phoneNumber: allocated.phoneNumber, price: quote.price, expiresAt })
    } catch (error) {
      await db.transaction(async (tx) => {
        await tx.update(nokosWallets).set({ balance: sql`${nokosWallets.balance} + ${quote.price}`, updatedAt: new Date() }).where(eq(nokosWallets.userId, userId))
        await tx.insert(nokosTransactions).values({
          id: makeId('trx'), userId, orderId: localId, type: 'refund',
          amount: quote.price, note: `Pengembalian dana pembelian ${displayService} (${displayCountry})`,
        })
      })
      const detail = safeProviderErrorMessage(error, config.apiKey).slice(0, 180)
      const offerUnavailable = /NO_OFFER_AVAILABLE|no offers? available/i.test(detail)
      const message = `Provider OTP gagal membuat nomor: ${detail}. Saldo sudah dikembalikan.`
      return NextResponse.json({ error: message }, { status: offerUnavailable ? 409 : 502 })
    }
  } catch (error) {
    const detail = 'Pembelian belum dapat diproses. Coba lagi.'
    return NextResponse.json({ error: detail }, { status: 503 })
  }
}
