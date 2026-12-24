import { and, eq, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/nokos/db'
import { nokosOrders, nokosTransactions, nokosWallets } from '@/lib/nokos/schema'
import { cancelOtpNumber, openProviderConfig, requestLatestOtp, resolveOtpProviderConfig } from '@/lib/nokos/provider'
import { ensureSettings, ensureWallet, getSession, makeId } from '@/lib/nokos/server'

export const dynamic = 'force-dynamic'

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session?.user) return NextResponse.json({ error: 'Silakan masuk kembali.' }, { status: 401 })
  const { id } = await context.params
  const userId = session.user.id

  try {
    await ensureWallet(userId)
    const settings = await ensureSettings()
    const config = resolveOtpProviderConfig(openProviderConfig(settings.providerConfig).otp)

    // 1. CEK DB LOKAL DULU
    const [orderAwal] = await db.select().from(nokosOrders)
      .where(and(eq(nokosOrders.id, id), eq(nokosOrders.userId, userId), eq(nokosOrders.status, 'active')))
      .limit(1)
    if (!orderAwal) return NextResponse.json({ error: 'Pesanan sudah selesai atau sudah dibatalkan.' }, { status: 409 })
    if (orderAwal.otp) return NextResponse.json({ error: 'Saldo tidak direfund karena OTP sudah diterima.' }, { status: 409 })
    if (new Date(orderAwal.createdAt).getTime() + 120_000 > Date.now()) {
      return NextResponse.json({ error: 'Pembatalan tersedia setelah 2 menit jika OTP belum masuk.' }, { status: 409 })
    }

    // 2. DELAY 3 DETIK - yang kamu mau
    await new Promise((r) => setTimeout(r, 3000))

    // 3. INI KUNCINYA: TANYA LANGSUNG KE SMSCODE, JANGAN TANYA DB LOKAL
    // allowResend: false = cuma GET orders/{id}, JANGAN kirim ulang OTP
    // pollOnly: true = timeout cepet 5 detik
    // previousOtp: null = ambil OTP apapun yang ada di provider, jangan dibandingin sama yang lama
    let otpDariProvider: string | null = null
    try {
      otpDariProvider = await requestLatestOtp(config, {
        providerOrderId: orderAwal.providerOrderId,
        phoneNumber: orderAwal.phoneNumber,
        reference: orderAwal.id,
        allowResend: false,
        previousOtp: null,
        pollOnly: true,
      })
    } catch (e) {
      // Kalau SMSCode lagi error / timeout, JANGAN langsung refund
      // Anggap aja OTP mungkin udah ada, tolak dulu biar kamu ga rugi
      console.warn('[cancel] Gagal cek OTP ke SMSCode, refund ditolak demi keamanan:', e)
      return NextResponse.json({ error: 'Gagal memastikan OTP ke provider. Coba lagi 10 detik.' }, { status: 503 })
    }

    // 4. KALAU DI SMSCODE UDAH ADA OTP, TOLAK REFUND + SIMPAN OTP-NYA KE DB
    if (otpDariProvider) {
      await db.update(nokosOrders).set({ otp: otpDariProvider }).where(eq(nokosOrders.id, id))
      return NextResponse.json({ error: `Saldo tidak direfund karena OTP sudah diterima di provider: ${otpDariProvider}` }, { status: 409 })
    }

    // 5. CEK LAGI DB SETELAH CEK PROVIDER - siapa tau OTP masuk pas kita lagi ngecek
    const [orderFinal] = await db.select().from(nokosOrders)
      .where(and(eq(nokosOrders.id, id), eq(nokosOrders.userId, userId), eq(nokosOrders.status, 'active')))
      .limit(1)
    if (!orderFinal) return NextResponse.json({ error: 'Pesanan sudah selesai atau sudah dibatalkan.' }, { status: 409 })
    if (orderFinal.otp) return NextResponse.json({ error: 'Saldo tidak direfund karena OTP sudah diterima.' }, { status: 409 })

    // 6. BARU KALAU PROVIDER BENERAN BILANG BELUM ADA OTP, CANCEL KE PROVIDER
    try {
      await cancelOtpNumber(config, { providerOrderId: orderFinal.providerOrderId, reference: orderFinal.id })
    } catch (e) {
      console.warn('[cancel] Cancel ke SMSCode gagal:', e)
      // Lanjut refund aja, karena di langkah 3 tadi provider udah bilang belum ada OTP
    }

    // 7. BARU REFUND LOKAL
    const result = await db.transaction(async (tx) => {
      const [order] = await tx.select().from(nokosOrders)
        .where(and(eq(nokosOrders.id, id), eq(nokosOrders.userId, userId), eq(nokosOrders.status, 'active')))
        .limit(1)
      if (!order) return null
      if (order.otp) return { alreadyReceivedOtp: true as const }
      await tx.update(nokosOrders).set({ status: 'cancelled' })
        .where(and(eq(nokosOrders.id, id), eq(nokosOrders.userId, userId), eq(nokosOrders.status, 'active')))
      await tx.update(nokosWallets).set({ balance: sql`${nokosWallets.balance} + ${order.price}`, updatedAt: new Date() })
        .where(eq(nokosWallets.userId, userId))
      await tx.insert(nokosTransactions).values({
        id: makeId('trx'), userId, orderId: order.id, type: 'refund', amount: order.price,
        note: `Refund pembatalan: OTP tidak muncul untuk ${order.phoneNumber}`
      })
      return order
    })

    if (!result) return NextResponse.json({ error: 'Pesanan sudah selesai atau sudah dibatalkan.' }, { status: 409 })
    if ('alreadyReceivedOtp' in result) return NextResponse.json({ error: 'Saldo tidak direfund karena OTP sudah diterima.' }, { status: 409 })
    return NextResponse.json({ ok: true, refunded: result.price })
  } catch {
    return NextResponse.json({ error: 'Pembatalan belum dapat diproses.' }, { status: 503 })
  }
}
