import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/nokos/db'
import { nokosDeposits } from '@/lib/nokos/schema'
import { ensureSettings } from '@/lib/nokos/server'
import { openProviderConfig } from '@/lib/nokos/provider'
import { creditBuatQrisDeposit, isBuatQrisClosed, isBuatQrisSuccess, verifyBuatQrisWebhookSignature } from '@/lib/nokos/buatqris'

export const dynamic = 'force-dynamic'

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

export async function POST(request: Request) {
  const body = await request.text()
  const settings = await ensureSettings()
  const paymentConfig = openProviderConfig(settings.providerConfig).payment
  if (!verifyBuatQrisWebhookSignature(body, request.headers.get('x-buatqris-signature'), paymentConfig)) {
    return NextResponse.json({ error: 'Signature webhook tidak valid.' }, { status: 401 })
  }

  let payload: Record<string, unknown>
  try {
    payload = asRecord(JSON.parse(body))
  } catch {
    return NextResponse.json({ error: 'Payload webhook tidak valid.' }, { status: 400 })
  }

  const data = asRecord(payload.data)
  const transactionIdValue = data.transaction_id ?? payload.transaction_id
  const transactionId = typeof transactionIdValue === 'string' || typeof transactionIdValue === 'number'
    ? String(transactionIdValue).trim()
    : ''
  const status = String(data.status ?? payload.status ?? '').toLowerCase()
  const amount = Number(data.amount ?? payload.amount)
  if (!transactionId || !Number.isSafeInteger(amount) || amount <= 0) {
    return NextResponse.json({ error: 'Data transaksi webhook tidak valid.' }, { status: 400 })
  }

  try {
    const [deposit] = await db.select().from(nokosDeposits).where(and(
      eq(nokosDeposits.providerReference, transactionId),
      eq(nokosDeposits.amount, amount),
    )).limit(1)
    if (!deposit) return NextResponse.json({ received: true })

    if (isBuatQrisSuccess(status) && (payload.event === undefined || payload.event === 'payment.success')) {
      const credited = await creditBuatQrisDeposit({ depositId: deposit.id, transactionId, amount })
      return NextResponse.json({ received: true, credited })
    }

    if (isBuatQrisClosed(status)) {
      await db.update(nokosDeposits).set({ status: status === 'expired' || status === 'expire' ? 'expired' : 'failed' }).where(and(
        eq(nokosDeposits.id, deposit.id),
        eq(nokosDeposits.status, 'pending'),
      ))
    }

    return NextResponse.json({ received: true })
  } catch {
    return NextResponse.json({ error: 'Webhook BuatQris belum dapat diproses.' }, { status: 503 })
  }
}
