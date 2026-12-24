import { and, desc, eq, lt } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db, pool } from '@/lib/nokos/db'
import { nokosDeposits, nokosOrders, nokosTransactions, nokosWallets } from '@/lib/nokos/schema'
import { ensureSettings, ensureWallet, getSession, settleExpiredOrders } from '@/lib/nokos/server'
import { isSmscodeProvider, openProviderConfig, resolveOtpProviderConfig } from '@/lib/nokos/provider'
import { isSmscodeWebhookEnabled } from '@/lib/nokos/smscode-webhook'
import { checkBuatQrisPayment, creditBuatQrisDeposit, isBuatQrisConfigured, isBuatQrisClosed, isBuatQrisSuccess } from '@/lib/nokos/buatqris'
import { checkKipayPayment, creditKipayDeposit, isKipayClosed, isKipayConfigured, isKipaySuccess } from '@/lib/nokos/kipay'
import { getActiveGateway } from '@/lib/nokos/gateway'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const session = await getSession()
  if (!session?.user) return NextResponse.json({ error: 'Silakan masuk kembali.' }, { status: 401 })
  const userId = session.user.id
  const admin = session.user.admin
  const now = new Date()

  try {
    const [, settings] = await Promise.all([
      ensureWallet(userId),
      ensureSettings(),
      settleExpiredOrders(userId, now),
      db.update(nokosDeposits).set({ status: 'expired' }).where(and(
        eq(nokosDeposits.userId, userId), eq(nokosDeposits.status, 'pending'), lt(nokosDeposits.expiresAt, now),
      )),
    ])
    const paymentConfig = openProviderConfig(settings.providerConfig).payment
    const pending = await db.select().from(nokosDeposits).where(and(
      eq(nokosDeposits.userId, userId), eq(nokosDeposits.status, 'pending'),
    )).limit(20)
    await Promise.all(pending.map(async (deposit) => {
      try {
        if (deposit.provider === 'kipay') {
          if (!isKipayConfigured()) return
          const checked = await checkKipayPayment(deposit.providerReference)
          if (isKipaySuccess(checked.status) && (checked.amount === null || checked.amount >= deposit.amount) && (!checked.transactionId || checked.transactionId === deposit.providerReference)) {
            await creditKipayDeposit({ depositId: deposit.id, transactionId: deposit.providerReference })
          } else if (isKipayClosed(checked.status)) {
            await db.update(nokosDeposits).set({ status: checked.status === 'expired' ? 'expired' : 'failed' }).where(and(eq(nokosDeposits.id, deposit.id), eq(nokosDeposits.status, 'pending')))
          }
          return
        }
        if (!isBuatQrisConfigured(paymentConfig)) return
        const checked = await checkBuatQrisPayment(deposit.providerReference, paymentConfig)
        if (isBuatQrisSuccess(checked.status) && checked.amount === deposit.amount && (!checked.transactionId || checked.transactionId === deposit.providerReference)) {
          await creditBuatQrisDeposit({ depositId: deposit.id, transactionId: checked.transactionId || deposit.providerReference, amount: checked.amount })
        } else if (isBuatQrisClosed(checked.status)) {
          await db.update(nokosDeposits).set({ status: 'failed' }).where(and(eq(nokosDeposits.id, deposit.id), eq(nokosDeposits.status, 'pending')))
        }
      } catch {
        // Provider downtime must not hide the user's existing QR transaction.
      }
    }))
    const [walletRows, orders, transactions, deposits, userCountRows] = await Promise.all([
      db.select().from(nokosWallets).where(eq(nokosWallets.userId, userId)).limit(1),
      db.select().from(nokosOrders).where(eq(nokosOrders.userId, userId)).orderBy(desc(nokosOrders.createdAt)).limit(30),
      db.select().from(nokosTransactions).where(eq(nokosTransactions.userId, userId)).orderBy(desc(nokosTransactions.createdAt)).limit(40),
      db.select().from(nokosDeposits).where(eq(nokosDeposits.userId, userId)).orderBy(desc(nokosDeposits.createdAt)).limit(20),
      pool.query<{ total: number }>('SELECT COUNT(*)::int AS total FROM users').then((res) => res.rows),
    ])
    const wallet = walletRows[0]
    const providerConfig = openProviderConfig(settings.providerConfig)
    const paymentGateway = await getActiveGateway()
    const otpConfig = resolveOtpProviderConfig(providerConfig.otp)
    return NextResponse.json({
      user: { name: session.user.name, email: session.user.email, admin },
      balance: wallet?.balance ?? 0,
      totalUsers: userCountRows[0]?.total ?? 0,
      settings: { feePercent: settings.feePercent, otpExpiryMinutes: settings.otpExpiryMinutes, resendCooldownSeconds: settings.resendCooldownSeconds },
      otpConfigured: Boolean(otpConfig.baseUrl && otpConfig.apiKey),
      otpProviderKind: isSmscodeProvider(otpConfig) ? 'smscode' : 'generic',
      paymentConfigured: paymentGateway === 'kipay' ? isKipayConfigured() : isBuatQrisConfigured(providerConfig.payment),
      paymentGateway,
      paymentWebhookUrl: admin ? new URL('/api/nokos/buatqris/webhook', request.url).toString() : '',
      otpWebhookEnabled: isSmscodeWebhookEnabled(),
      otpWebhookUrl: admin ? new URL('/api/nokos/smscode/webhook', request.url).toString() : '',
      orders: orders.map(({ providerOrderId: _providerOrderId, smsRevision: _smsRevision, ...order }) => order),
      transactions,
      deposits,
    })
  } catch {
    return NextResponse.json({ error: 'Data portal belum dapat dimuat. Coba lagi sebentar.' }, { status: 503 })
  }
}
