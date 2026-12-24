import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/nokos/db'
import { nokosDeposits } from '@/lib/nokos/schema'
import { BuatQrisApiError, createBuatQrisPayment, isBuatQrisConfigured } from '@/lib/nokos/buatqris'
import { KipayApiError, createKipayPayment, isKipayConfigured } from '@/lib/nokos/kipay'
import { getActiveGateway } from '@/lib/nokos/gateway'
import { ensureSettings, getSession, makeId } from '@/lib/nokos/server'
import { openProviderConfig } from '@/lib/nokos/provider'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const session = await getSession()
  if (!session?.user) return NextResponse.json({ error: 'Silakan masuk kembali.' }, { status: 401 })
  const userId = session.user.id

  try {
    const body = await request.json() as { amount?: unknown }
    const amount = Number(body.amount)
    if (!Number.isSafeInteger(amount) || amount < 1_000 || amount > 2_000_000) {
      return NextResponse.json({ error: 'Nominal isi saldo harus Rp1.000–Rp2.000.000.' }, { status: 400 })
    }
    const settings = await ensureSettings()
    const gateway = await getActiveGateway()
    const label = gateway === 'kipay' ? 'KiPay' : 'BuatQris'
    const paymentConfig = openProviderConfig(settings.providerConfig).payment
    const configured = gateway === 'kipay' ? isKipayConfigured() : isBuatQrisConfigured(paymentConfig)
    if (!configured) return NextResponse.json({ error: `Kredensial ${label} belum dikonfigurasi.` }, { status: 503 })

    const id = makeId('dep')
    await db.insert(nokosDeposits).values({ id, userId, provider: gateway, providerReference: id, amount, status: 'pending' })
    try {
      const payment = gateway === 'kipay'
        ? await createKipayPayment({ reference: id, amount }).then((result) => ({
          reference: result.reference, qrPayload: result.qrPayload, qrImageUrl: null, paymentUrl: null,
          expiresAt: result.expiresAt, payAmount: result.payAmount as number | null,
        }))
        : await createBuatQrisPayment({ reference: id, amount }, paymentConfig).then((result) => ({ ...result, payAmount: null as number | null }))
      const [deposit] = await db.update(nokosDeposits).set({
        providerReference: payment.reference,
        qrPayload: payment.qrPayload,
        qrImageUrl: payment.qrImageUrl,
        paymentUrl: payment.paymentUrl,
        payAmount: payment.payAmount,
        expiresAt: payment.expiresAt,
      }).where(eq(nokosDeposits.id, id)).returning()
      return NextResponse.json({ deposit }, { status: 201 })
    } catch (error) {
      await db.update(nokosDeposits).set({ status: 'failed' }).where(eq(nokosDeposits.id, id))
      const detail = error instanceof BuatQrisApiError || error instanceof KipayApiError
        ? error.message
        : `Tidak dapat terhubung ke ${label}. Periksa koneksi dan coba lagi.`
      return NextResponse.json({ error: `${detail} Saldo belum berubah.` }, { status: 502 })
    }
  } catch {
    return NextResponse.json({ error: 'Permintaan isi saldo belum dapat diproses.' }, { status: 503 })
  }
}
