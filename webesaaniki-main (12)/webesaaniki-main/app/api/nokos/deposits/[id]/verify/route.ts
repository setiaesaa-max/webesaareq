import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/nokos/db'
import { nokosDeposits } from '@/lib/nokos/schema'
import { checkBuatQrisPayment, creditBuatQrisDeposit, isBuatQrisClosed, isBuatQrisConfigured, isBuatQrisSuccess } from '@/lib/nokos/buatqris'
import { checkKipayPayment, creditKipayDeposit, isKipayClosed, isKipayConfigured, isKipaySuccess } from '@/lib/nokos/kipay'
import { ensureSettings, getSession } from '@/lib/nokos/server'
import { openProviderConfig } from '@/lib/nokos/provider'

export const dynamic = 'force-dynamic'

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session?.user) return NextResponse.json({ error: 'Silakan masuk kembali.' }, { status: 401 })
  const { id } = await context.params
  const userId = session.user.id

  try {
    const [deposit] = await db.select().from(nokosDeposits).where(and(eq(nokosDeposits.id, id), eq(nokosDeposits.userId, userId))).limit(1)
    if (!deposit) return NextResponse.json({ error: 'Pembayaran tidak ditemukan.' }, { status: 404 })
    if (deposit.status === 'paid') return NextResponse.json({ status: 'paid', balanceUpdated: true })
    if (deposit.status !== 'pending' && deposit.status !== 'expired') return NextResponse.json({ status: deposit.status, balanceUpdated: false })
    if (deposit.status === 'pending' && deposit.expiresAt && deposit.expiresAt <= new Date()) {
      await db.update(nokosDeposits).set({ status: 'expired' }).where(and(eq(nokosDeposits.id, id), eq(nokosDeposits.userId, userId), eq(nokosDeposits.status, 'pending')))
    }

    // Verifikasi memakai gateway yang dipakai saat deposit dibuat, bukan gateway yang aktif sekarang.
    if (deposit.provider === 'kipay') {
      if (!isKipayConfigured()) return NextResponse.json({ error: 'Kredensial KiPay belum dikonfigurasi.' }, { status: 503 })
      const verified = await checkKipayPayment(deposit.providerReference)
      if (isKipaySuccess(verified.status)) {
        if ((verified.amount !== null && verified.amount < deposit.amount) || (verified.transactionId && verified.transactionId !== deposit.providerReference)) {
          return NextResponse.json({ error: 'Data transaksi KiPay tidak cocok dengan deposit.' }, { status: 502 })
        }
        const balanceUpdated = await creditKipayDeposit({ depositId: deposit.id, transactionId: deposit.providerReference })
        const [current] = await db.select({ status: nokosDeposits.status }).from(nokosDeposits).where(eq(nokosDeposits.id, id)).limit(1)
        return NextResponse.json({ status: current?.status ?? (balanceUpdated ? 'paid' : 'pending'), balanceUpdated })
      }
      if (isKipayClosed(verified.status)) {
        const status = verified.status === 'expired' ? 'expired' : 'failed'
        await db.update(nokosDeposits).set({ status }).where(and(eq(nokosDeposits.id, id), eq(nokosDeposits.userId, userId), eq(nokosDeposits.status, 'pending')))
        return NextResponse.json({ status, balanceUpdated: false })
      }
      return NextResponse.json({ status: deposit.expiresAt && deposit.expiresAt <= new Date() ? 'expired' : 'pending', balanceUpdated: false })
    }

    const settings = await ensureSettings()
    const paymentConfig = openProviderConfig(settings.providerConfig).payment
    if (!isBuatQrisConfigured(paymentConfig)) return NextResponse.json({ error: 'Kredensial BuatQris belum dikonfigurasi.' }, { status: 503 })
    const verified = await checkBuatQrisPayment(deposit.providerReference, paymentConfig)
    if (isBuatQrisSuccess(verified.status)) {
      if (verified.amount !== deposit.amount || (verified.transactionId && verified.transactionId !== deposit.providerReference)) {
        return NextResponse.json({ error: 'Data transaksi BuatQris tidak cocok dengan deposit.' }, { status: 502 })
      }
      const balanceUpdated = await creditBuatQrisDeposit({ depositId: deposit.id, transactionId: verified.transactionId, amount: verified.amount })
      const [current] = await db.select({ status: nokosDeposits.status }).from(nokosDeposits).where(eq(nokosDeposits.id, id)).limit(1)
      return NextResponse.json({ status: current?.status ?? (balanceUpdated ? 'paid' : 'pending'), balanceUpdated })
    }
    if (isBuatQrisClosed(verified.status)) {
      const status = ['expired', 'expire'].includes(verified.status) ? 'expired' : 'failed'
      await db.update(nokosDeposits).set({ status }).where(and(eq(nokosDeposits.id, id), eq(nokosDeposits.userId, userId), eq(nokosDeposits.status, 'pending')))
      return NextResponse.json({ status, balanceUpdated: false })
    }
    return NextResponse.json({ status: deposit.expiresAt && deposit.expiresAt <= new Date() ? 'expired' : 'pending', balanceUpdated: false })
  } catch {
    return NextResponse.json({ error: 'Status pembayaran belum dapat diperiksa. Coba lagi.' }, { status: 502 })
  }
}
