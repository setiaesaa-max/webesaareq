import 'server-only'
import { and, eq, isNull, or, sql } from 'drizzle-orm'
import { db } from '@/lib/nokos/db'
import { nokosDeposits, nokosTransactions, nokosWallets } from '@/lib/nokos/schema'
import { ensureWallet, makeId } from '@/lib/nokos/server'

const DEFAULT_BASE_URL = 'https://api.kipay.biz.id'

/**
 * Kredensial KiPay (isi di Environment Variables, jangan ditulis di kode):
 *   KIPAY_API_KEY     = qpg_pub_xxxxx   (API key project)
 *   KIPAY_PAYMENT_URL = https://api.kipay.biz.id/pay/qpg_pub_xxxxx  (opsional, API key diambil dari akhir link ini)
 *   KIPAY_BASE_URL    = https://api.kipay.biz.id  (opsional)
 */
function getApiKey() {
  const direct = process.env.KIPAY_API_KEY?.trim()
  const fromLink = process.env.KIPAY_PAYMENT_URL?.trim().split('?')[0].replace(/\/+$/, '').split('/').pop()
  const key = direct || fromLink || ''
  return /^[A-Za-z0-9_-]{8,128}$/.test(key) ? key : ''
}

function getBaseUrl() {
  const raw = (process.env.KIPAY_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '')
  try {
    const url = new URL(raw)
    const host = url.hostname.toLowerCase()
    const trusted = host === 'kipay.id' || host.endsWith('.kipay.id') || host === 'kipay.biz.id' || host.endsWith('.kipay.biz.id')
    if (url.protocol !== 'https:' || !trusted || url.username || url.password) return DEFAULT_BASE_URL
    return `${url.protocol}//${url.host}`
  } catch {
    return DEFAULT_BASE_URL
  }
}

export function isKipayConfigured() {
  return Boolean(getApiKey())
}

export class KipayApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'KipayApiError'
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

async function kipayRequest(path: string, init: { method: 'GET' | 'POST'; body?: Record<string, unknown> }) {
  const apiKey = getApiKey()
  if (!apiKey) throw new KipayApiError('Kredensial KiPay belum dikonfigurasi.')
  let response: Response
  try {
    response = await fetch(`${getBaseUrl()}/api/pay/${apiKey}${path}`, {
      method: init.method,
      headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new KipayApiError('Tidak dapat terhubung ke KiPay.')
  }
  const raw = await response.text()
  let payload: unknown = null
  try { payload = JSON.parse(raw) } catch { payload = null }
  const root = asRecord(payload)
  if (!response.ok) {
    const providerMessage = String(root.message ?? root.error ?? '').replaceAll(apiKey, '[disamarkan]').replace(/[\r\n\t]+/g, ' ').slice(0, 240)
    throw new KipayApiError(`KiPay menolak permintaan: ${providerMessage || `HTTP ${response.status}`}.`)
  }
  if (!payload || typeof payload !== 'object') throw new KipayApiError('KiPay memberi respons yang tidak dapat dibaca.')
  return asRecord(root.data ?? root)
}

// KiPay mengirim waktu kedaluwarsa tanpa zona waktu (contoh "2026-08-26 06:50:08") dalam UTC.
function parseExpiry(value: unknown) {
  const fallback = new Date(Date.now() + 15 * 60_000)
  if (typeof value !== 'string' || !value.trim()) return fallback
  const text = value.trim()
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/.test(text)
  const date = new Date(hasZone ? text : `${text.replace(' ', 'T')}+07:00`)
  return Number.isNaN(date.getTime()) ? fallback : date
}

export async function createKipayPayment(input: { reference: string; amount: number }) {
  const data = await kipayRequest('/transactions', { method: 'POST', body: { amount: input.amount, note: input.reference } })
  const trxId = typeof data.trx_id === 'string' ? data.trx_id.trim() : ''
  const payAmount = Number(data.amount)
  const qrPayload = typeof data.qr_payload === 'string' ? data.qr_payload.trim() : ''
  // qr_url bawaan KiPay mengandung API key, sehingga sengaja tidak disimpan / dikirim ke browser.
  if (!trxId || !Number.isSafeInteger(payAmount) || payAmount < input.amount || !qrPayload) {
    throw new KipayApiError('Respons QRIS KiPay tidak valid.')
  }
  return { reference: trxId, payAmount, qrPayload, expiresAt: parseExpiry(data.expires_at) }
}

export async function checkKipayPayment(trxId: string) {
  const data = await kipayRequest(`/transactions/${encodeURIComponent(trxId)}`, { method: 'GET' })
  const rawAmount = data.amount
  const returnedId = typeof data.trx_id === 'string' ? data.trx_id.trim() : ''
  return {
    transactionId: returnedId,
    amount: rawAmount !== undefined && Number.isSafeInteger(Number(rawAmount)) ? Number(rawAmount) : null,
    status: String(data.status ?? '').trim().toLowerCase(),
  }
}

export const isKipaySuccess = (status: string) => status === 'paid'
export const isKipayClosed = (status: string) => status === 'expired' || status === 'failed' || status === 'cancelled'

export async function creditKipayDeposit(input: { depositId: string; transactionId: string }) {
  const [deposit] = await db.select().from(nokosDeposits).where(eq(nokosDeposits.id, input.depositId)).limit(1)
  if (!deposit || deposit.provider !== 'kipay' || deposit.providerReference !== input.transactionId) return false

  // KiPay: saldo masuk penuh sesuai nominal pilihan user. Kode unik & biaya admin tidak ikut dikreditkan.
  if (!Number.isSafeInteger(deposit.amount) || deposit.amount <= 0) return false

  await ensureWallet(deposit.userId)
  return db.transaction(async (tx) => {
    const [credited] = await tx.update(nokosDeposits).set({ status: 'paid', creditedAt: new Date() }).where(and(
      eq(nokosDeposits.id, deposit.id),
      eq(nokosDeposits.userId, deposit.userId),
      eq(nokosDeposits.provider, 'kipay'),
      eq(nokosDeposits.providerReference, input.transactionId),
      or(eq(nokosDeposits.status, 'pending'), eq(nokosDeposits.status, 'expired')),
      isNull(nokosDeposits.creditedAt),
    )).returning({ amount: nokosDeposits.amount })
    if (!credited) {
      const [current] = await tx.select({ creditedAt: nokosDeposits.creditedAt }).from(nokosDeposits).where(eq(nokosDeposits.id, deposit.id)).limit(1)
      return Boolean(current?.creditedAt)
    }

    const creditedAmount = credited.amount
    await tx.insert(nokosWallets).values({ userId: deposit.userId, balance: creditedAmount }).onConflictDoUpdate({
      target: nokosWallets.userId,
      set: { balance: sql`${nokosWallets.balance} + ${creditedAmount}`, updatedAt: new Date() },
    })
    await tx.insert(nokosTransactions).values({
      id: makeId('trx'),
      userId: deposit.userId,
      depositId: deposit.id,
      type: 'topup',
      amount: creditedAmount,
      note: 'Isi saldo Qris',
    })
    return true
  })
}
