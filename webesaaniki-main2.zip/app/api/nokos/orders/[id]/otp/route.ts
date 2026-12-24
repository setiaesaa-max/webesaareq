import { and, eq, gt, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/nokos/db'
import { nokosOrders } from '@/lib/nokos/schema'
import { openProviderConfig, requestLatestOtp, resolveOtpProviderConfig } from '@/lib/nokos/provider'
import { ensureSettings, getSession } from '@/lib/nokos/server'

export const dynamic = 'force-dynamic'

const lastProviderCheck = new Map<string, number>()
// Tandain order yang baru aja di-resend, biar Cek berikutnya WAJIB nanya provider, bukan balikin OTP lama dari DB
const justResent = new Map<string, number>()

// Baca status OTP dari database saja (tidak menghubungi provider).
// Dipakai browser untuk menampilkan OTP yang sudah masuk lewat webhook SMSCode.
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session?.user) return NextResponse.json({ error: 'Silakan masuk kembali.' }, { status: 401 })
  const { id } = await context.params
  const [order] = await db.select({ otp: nokosOrders.otp, status: nokosOrders.status, requestCount: nokosOrders.requestCount })
    .from(nokosOrders).where(and(eq(nokosOrders.id, id), eq(nokosOrders.userId, session.user.id))).limit(1)
  if (!order) return NextResponse.json({ error: 'Pesanan tidak ditemukan.' }, { status: 404 })
  return NextResponse.json(order)
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session?.user) return NextResponse.json({ error: 'Silakan masuk kembali.' }, { status: 401 })
  const { id } = await context.params
  const userId = session.user.id
  const now = new Date()
  const isBackgroundPoll = request.headers.get('x-otp-background-poll') === '1'

  // Baca action dari body frontend: { action: 'resend' } atau { action: 'check' }
  let action = isBackgroundPoll ? 'check' : 'resend'
  try {
    const body = await request.json().catch(() => null) as { action?: string } | null
    if (body?.action === 'resend' || body?.action === 'check') action = body.action
  } catch { /* body kosong, pakai header aja */ }
  const isResend = action === 'resend'

  try {
    const [order] = await db.select().from(nokosOrders).where(and(eq(nokosOrders.id, id), eq(nokosOrders.userId, userId))).limit(1)
    if (!order) return NextResponse.json({ error: 'Pesanan tidak ditemukan.' }, { status: 404 })
    if (order.status !== 'active' || (order.expiresAt <= now && !isBackgroundPoll)) {
      if (order.status === 'active') await db.update(nokosOrders).set({ status: 'expired' }).where(and(eq(nokosOrders.id, id), eq(nokosOrders.userId, userId)))
      return NextResponse.json({ error: 'Waktu pesanan sudah habis.' }, { status: 410 })
    }

    // === RESEND: langsung ke provider, jangan dicek throttle dulu ===
    if (isResend) {
      justResent.set(id, now.getTime())
      lastProviderCheck.set(id, now.getTime())
      const settings = await ensureSettings()
      const config = resolveOtpProviderConfig(openProviderConfig(settings.providerConfig).otp)
      const otp = await requestLatestOtp(config, {
        providerOrderId: order.providerOrderId,
        phoneNumber: order.phoneNumber,
        reference: order.id,
        allowResend: true, // <-- PAKSA resend ke smscode
        previousOtp: order.otp,
        pollOnly: false,
      })
      // Update lastRequestedAt + requestCount biar keitung di UI "Permintaan ke-X"
      await db.update(nokosOrders).set({
        lastRequestedAt: now,
        requestCount: sql`${nokosOrders.requestCount} + 1`,
        ...(otp ? { otp } : {}),
      }).where(and(eq(nokosOrders.id, id), eq(nokosOrders.userId, userId)))
      return NextResponse.json({
        otp: otp ?? order.otp ?? null,
        requestCount: order.requestCount + 1,
        message: otp ? 'OTP baru diterima.' : 'Kirim ulang diminta. Tunggu otp otomatis diminta.',
      })
    }

    // === CEK: kalau baru aja resend (< 60 detik), JANGAN balikin OTP lama dari DB. Wajib nanya provider ===
    const resentAt = justResent.get(id) ?? 0
    const isAfterResend = now.getTime() - resentAt < 60_000

    if (isBackgroundPoll && order.otp && !isAfterResend) {
      return NextResponse.json({ otp: order.otp, requestCount: order.requestCount, message: 'OTP ditemukan.' })
    }

    // Throttle 5 detik untuk cek biasa
    if (isBackgroundPoll) {
      const lastCheck = lastProviderCheck.get(id) ?? 0
      if (now.getTime() - lastCheck < 5000 && !isAfterResend) {
        return NextResponse.json({ otp: order.otp ?? null, requestCount: order.requestCount, message: 'Belum ada SMS masuk.' })
      }
      lastProviderCheck.set(id, now.getTime())
    }

    const settings = await ensureSettings()
    const initialPoll = !order.otp
    const [claim] = await db.update(nokosOrders).set({
      lastRequestedAt: isBackgroundPoll ? order.lastRequestedAt : now,
      requestCount: initialPoll || isBackgroundPoll ? order.requestCount : sql`${nokosOrders.requestCount} + 1`,
    }).where(and(
      eq(nokosOrders.id, id),
      eq(nokosOrders.userId, userId),
      eq(nokosOrders.status, 'active'),
      gt(nokosOrders.expiresAt, now),
      sql`true`,
    )).returning({ providerOrderId: nokosOrders.providerOrderId, phoneNumber: nokosOrders.phoneNumber })

    if (!claim) {
      const remaining = order.lastRequestedAt
        ? Math.max(1, Math.ceil((settings.resendCooldownSeconds * 1000 - (now.getTime() - order.lastRequestedAt.getTime())) / 1000))
        : settings.resendCooldownSeconds
      return NextResponse.json({ error: 'Tunggu sebentar sebelum meminta OTP lagi.', retryAfterSeconds: remaining }, { status: 429 })
    }

    const config = resolveOtpProviderConfig(openProviderConfig(settings.providerConfig).otp)
    const otp = await requestLatestOtp(config, {
      providerOrderId: claim.providerOrderId,
      phoneNumber: claim.phoneNumber,
      reference: order.id,
      allowResend: false, // Cek doang, jangan resend lagi
      previousOtp: order.otp,
      pollOnly: true,
    })
    if (otp) {
      await db.update(nokosOrders).set({ otp }).where(and(eq(nokosOrders.id, id), eq(nokosOrders.userId, userId), eq(nokosOrders.status, 'active')))
      // Kalau OTP baru ketemu setelah resend, bersihin tanda resend-nya
      if (otp !== order.otp) justResent.delete(id)
    }
    const finalCount = isBackgroundPoll ? order.requestCount : (initialPoll ? order.requestCount : order.requestCount + 1)
    return NextResponse.json({ otp, requestCount: finalCount, message: otp ? 'OTP baru diterima.' : 'Belum ada SMS masuk. Tombol cek otp hanya cadangan semua otp otomatis diminta.' })
  } catch (error) {
    const providerMessage = error instanceof Error ? error.message : ''
    const cooldownMatch = providerMessage.match(/(?:retry|wait|cooldown|tunggu)[^\d]{0,24}(\d+)\s*(?:s|sec|second|detik)?/i) ?? providerMessage.match(/(\d+)\s*(?:s|sec|second|detik)/i)
    const retryAfterSeconds = cooldownMatch ? Math.max(1, Number(cooldownMatch[1])) : null
    if (retryAfterSeconds && !isBackgroundPoll) {
      const currentSettings = await ensureSettings()
      const providerCooldownMs = Math.max(0, retryAfterSeconds - currentSettings.resendCooldownSeconds) * 1000
      const providerReadyAt = new Date(now.getTime() + providerCooldownMs)
      await db.update(nokosOrders).set({ lastRequestedAt: providerReadyAt }).where(and(eq(nokosOrders.id, id), eq(nokosOrders.userId, userId), eq(nokosOrders.status, 'active')))
      return NextResponse.json({ error: `Provider belum mengizinkan OTP baru. Tunggu ${retryAfterSeconds} detik.`, retryAfterSeconds }, { status: 429 })
    }
    return NextResponse.json({ error: 'Provider OTP belum merespons. Coba lagi setelah jeda permintaan.' }, { status: 502 })
  }
}
