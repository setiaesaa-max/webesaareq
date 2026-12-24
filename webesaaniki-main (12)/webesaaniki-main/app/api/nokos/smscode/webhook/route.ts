import { and, eq, isNull, lt, or, type SQL } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db, ensureNokosSchema } from '@/lib/nokos/db'
import { nokosOrders } from '@/lib/nokos/schema'
import { isSmscodeWebhookEnabled, parseSmscodeWebhook, verifySmscodeWebhookSignature } from '@/lib/nokos/smscode-webhook'

export const dynamic = 'force-dynamic'

// SMSCode memutus request setelah 3 detik dan mengulang kalau respons bukan 2xx
// (10 detik, 1 menit, 5 menit), jadi handler ini sengaja ringan: 1 query saja.
export async function POST(request: Request) {
  if (!isSmscodeWebhookEnabled()) {
    return NextResponse.json({ error: 'Webhook SMSCode belum dikonfigurasi (SMSCODE_WEBHOOK_SECRET).' }, { status: 503 })
  }

  const body = await request.text()
  if (!verifySmscodeWebhookSignature(body, request.headers.get('x-webhook-signature'))) {
    return NextResponse.json({ error: 'Signature webhook tidak valid.' }, { status: 401 })
  }

  const payload = parseSmscodeWebhook(body)
  if (!payload) return NextResponse.json({ error: 'Payload webhook tidak valid.' }, { status: 400 })

  // Event lain (completed / expired / canceled) dan event Test cukup di-ACK.
  // Refund tetap ditangani alur internal (cancel + settleExpiredOrders) supaya saldo tidak dobel.
  if (payload.event !== 'order.otp_received' || !payload.orderId || !payload.otp) {
    return NextResponse.json({ received: true, ignored: true })
  }

  try {
    await ensureNokosSchema()
    // Event bisa datang duplikat / tidak berurutan: hanya terima sms_revision yang lebih baru.
    const conditions: SQL[] = [eq(nokosOrders.providerOrderId, payload.orderId), eq(nokosOrders.status, 'active')]
    if (payload.smsRevision !== null) {
      conditions.push(or(isNull(nokosOrders.smsRevision), lt(nokosOrders.smsRevision, payload.smsRevision))!)
    }
    const updated = await db.update(nokosOrders)
      .set({ otp: payload.otp, ...(payload.smsRevision !== null ? { smsRevision: payload.smsRevision } : {}) })
      .where(and(...conditions))
      .returning({ id: nokosOrders.id })
    return NextResponse.json({ received: true, updated: updated.length })
  } catch {
    // 5xx => SMSCode akan mengirim ulang.
    return NextResponse.json({ error: 'Webhook SMSCode belum dapat diproses.' }, { status: 503 })
  }
}
