import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { and, eq, isNull, or, sql } from 'drizzle-orm'
import { db } from '@/lib/nokos/db'
import { nokosDeposits, nokosTransactions, nokosWallets, type PaymentProviderConfig } from '@/lib/nokos/schema'
import { calculateDepositFee } from '@/lib/nokos/payment-fee'
import { ensureWallet, makeId } from '@/lib/nokos/server'

const BUATQRIS_API = 'https://api.buatqris.site'
const BUATQRIS_STATUS_API = 'https://app.buatqris.site/api'
const SUCCESS_STATUSES = new Set(['success', 'paid', 'settlement', 'completed', 'complete'])
const CLOSED_STATUSES = new Set(['expired', 'expire', 'failed', 'cancelled', 'canceled'])

function getBuatQrisAccountId() {
  return process.env.BUATQRIS_ACCOUNT_ID?.trim()
}

function getBuatQrisSecretToken() {
  return process.env.BUATQRIS_SECRET_TOKEN?.trim()
}

export function isBuatQrisConfigured(_config?: Pick<PaymentProviderConfig, 'apiKey'>) {
  return Boolean(getBuatQrisAccountId() && getBuatQrisSecretToken())
}

function getCredentials(_config?: Pick<PaymentProviderConfig, 'apiKey'>) {
  const accountId = getBuatQrisAccountId()
  const secretToken = getBuatQrisSecretToken()
  if (!accountId || !secretToken) throw new Error('Kredensial BuatQris belum dikonfigurasi.')
  return { accountId, secretToken }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function responseData(value: unknown) {
  const root = asRecord(value)
  return asRecord(root.data ?? root)
}

export class BuatQrisApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BuatQrisApiError'
  }
}

async function buatQrisRequest(values: Record<string, string>, config?: Pick<PaymentProviderConfig, 'apiKey'>, endpoint = BUATQRIS_API) {
  const { accountId, secretToken } = getCredentials(config)
  const body = new URLSearchParams({
    account_id: accountId,
    secret_token: secretToken,
    ...values,
  })
  const response = await fetch(`${BUATQRIS_API}/api`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  })
  const rawResponse = await response.text()
  let payload: unknown = null
  try {
    payload = JSON.parse(rawResponse)
  } catch {
    payload = null
  }
  const root = asRecord(payload)
  if (!response.ok || root.success === false) {
    const providerMessage = String(root.message ?? root.error ?? '').trim()
    const safeMessage = providerMessage
      .replaceAll(secretToken, '[disamarkan]')
      .replaceAll(accountId, '[disamarkan]')
      .replace(/[\r\n\t]+/g, ' ')
      .slice(0, 240)
    const reason = safeMessage || `HTTP ${response.status}`
    throw new BuatQrisApiError(`BuatQris menolak permintaan: ${reason}.`)
  }
  if (!payload || typeof payload !== 'object') {
    throw new BuatQrisApiError('BuatQris memberi respons yang tidak dapat dibaca.')
  }
  return responseData(payload)
}

function isSafeBuatQrisUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:'
      && !url.username
      && !url.password
      && url.hostname === 'app.buatqris.site'
  } catch {
    return false
  }
}

export async function createBuatQrisPayment(input: { reference: string; amount: number }, config?: Pick<PaymentProviderConfig, 'apiKey'>) {
  const data = await buatQrisRequest({
    action: 'api_create_qris',
    amount: String(input.amount),
    description: `Isi saldo ${input.reference}`,
    fee_by: 'user',
  }, config)
  const reference = typeof data.transaction_id === 'string' || typeof data.transaction_id === 'number'
    ? String(data.transaction_id).trim()
    : ''
  const qrUrl = typeof data.qr_url === 'string' ? data.qr_url.trim() : ''
  const qrPayload = typeof data.qris_string === 'string'
    ? data.qris_string.trim()
    : typeof data.qr_string === 'string'
      ? data.qr_string.trim()
      : ''
  if (!reference || (!qrPayload && (!qrUrl || !isSafeBuatQrisUrl(qrUrl)))) {
    throw new Error('Respons QRIS BuatQris tidak valid.')
  }

  return {
    reference,
    qrPayload: qrPayload || null,
    qrImageUrl: qrUrl && isSafeBuatQrisUrl(qrUrl) ? qrUrl : null,
    paymentUrl: null,
    expiresAt: new Date(Date.now() + 15 * 60_000),
  }
}

export async function checkBuatQrisPayment(transactionId: string, config?: Pick<PaymentProviderConfig, 'apiKey'>) {
  const data = await buatQrisRequest({ action: 'api_check_status', transaction_id: transactionId }, config, BUATQRIS_STATUS_API)
  const providerTransactionId = data.transaction_id ?? data.id ?? data.reference ?? data.trx_id
  const rawAmount = data.amount ?? data.total_amount ?? data.nominal
  return {
    transactionId: typeof providerTransactionId === 'string' || typeof providerTransactionId === 'number'
      ? String(providerTransactionId).trim()
      : '',
    amount: Number.isSafeInteger(Number(rawAmount)) ? Number(rawAmount) : null,
    status: String(data.status ?? data.transaction_status ?? data.payment_status ?? '').trim().toLowerCase(),
  }
}

export function isBuatQrisSuccess(status: string) {
  return SUCCESS_STATUSES.has(status.toLowerCase())
}

export function isBuatQrisClosed(status: string) {
  return CLOSED_STATUSES.has(status.toLowerCase())
}

export function verifyBuatQrisWebhookSignature(body: string, signature: string | null, config?: Pick<PaymentProviderConfig, 'apiKey'>) {
  const secretToken = getBuatQrisSecretToken()
  if (!secretToken || !signature?.startsWith('sha256=')) return false
  const expected = Buffer.from(`sha256=${createHmac('sha256', secretToken).update(body).digest('hex')}`)
  const received = Buffer.from(signature)
  return expected.length === received.length && timingSafeEqual(expected, received)
}

export async function creditBuatQrisDeposit(input: { depositId: string; transactionId: string; amount: number }) {
  const [deposit] = await db.select().from(nokosDeposits).where(eq(nokosDeposits.id, input.depositId)).limit(1)
  if (!deposit || deposit.amount !== input.amount) return false
  if (input.transactionId && deposit.providerReference !== input.transactionId) return false

  const fee = calculateDepositFee(deposit.amount)
  const netAmount = deposit.amount - fee
  if (!Number.isSafeInteger(netAmount) || netAmount <= 0) return false

  await ensureWallet(deposit.userId)
  return db.transaction(async (tx) => {
    const [credited] = await tx.update(nokosDeposits).set({ status: 'paid', creditedAt: new Date() }).where(and(
      eq(nokosDeposits.id, deposit.id),
      eq(nokosDeposits.userId, deposit.userId),
      eq(nokosDeposits.providerReference, input.transactionId),
      eq(nokosDeposits.amount, input.amount),
      or(eq(nokosDeposits.status, 'pending'), eq(nokosDeposits.status, 'expired')),
      isNull(nokosDeposits.creditedAt),
    )).returning({ amount: nokosDeposits.amount })
    if (!credited) {
      const [current] = await tx.select({ creditedAt: nokosDeposits.creditedAt }).from(nokosDeposits).where(eq(nokosDeposits.id, deposit.id)).limit(1)
      return Boolean(current?.creditedAt)
    }

    const creditedAmount = credited.amount - calculateDepositFee(credited.amount)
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
      note: `Isi saldo Qris · biaya 2% Rp${fee.toLocaleString('id-ID')}`,
    })
    return true
  })
}
