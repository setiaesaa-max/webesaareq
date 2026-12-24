import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'

// Secret dari dashboard SMSCode (Webhook Secret, read-only, dibuat otomatis saat URL pertama kali disimpan).
// Simpan di environment variable SMSCODE_WEBHOOK_SECRET.
export function getSmscodeWebhookSecret() {
  return process.env.SMSCODE_WEBHOOK_SECRET?.trim() ?? ''
}

export function isSmscodeWebhookEnabled() {
  return getSmscodeWebhookSecret() !== ''
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

// Header: X-Webhook-Signature: sha256=<HMAC-SHA256(body, secret)>
// Dokumentasi tidak menyebut encoding digest, jadi hex dan base64 sama-sama diterima.
export function verifySmscodeWebhookSignature(rawBody: string, header: string | null) {
  const secret = getSmscodeWebhookSecret()
  if (!secret || !header) return false
  const received = header.trim().replace(/^sha256=/i, '')
  if (!received) return false
  const hmac = () => createHmac('sha256', secret).update(rawBody, 'utf8')
  return safeEqual(hmac().digest('hex'), received.toLowerCase()) || safeEqual(hmac().digest('base64'), received)
}

export type SmscodeWebhookEvent = 'order.otp_received' | 'order.completed' | 'order.expired' | 'order.canceled'

export type SmscodeWebhookPayload = {
  event: string
  orderId: string
  otp: string | null
  smsRevision: number | null
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

export function parseSmscodeWebhook(rawBody: string): SmscodeWebhookPayload | null {
  let json: unknown
  try {
    json = JSON.parse(rawBody)
  } catch {
    return null
  }
  const payload = asRecord(json)
  const data = asRecord(payload.data)
  const event = typeof payload.event === 'string' ? payload.event : ''
  const orderValue = data.order_id
  const orderId = typeof orderValue === 'string' || typeof orderValue === 'number' ? String(orderValue).trim() : ''

  let otp: string | null = null
  const code = data.otp_code
  if (typeof code === 'number') otp = String(code)
  else if (typeof code === 'string' && code.trim()) otp = code.trim()
  else if (typeof data.otp_message === 'string') otp = data.otp_message.match(/\b\d{4,8}\b/)?.[0] ?? null

  const revision = Number(data.sms_revision)
  return { event, orderId, otp, smsRevision: Number.isSafeInteger(revision) ? revision : null }
}
